/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {
  ChevronLeft,
  LayoutGrid,
  Loader2,
  LogIn,
  Moon,
  RefreshCw,
  Sun,
  Truck,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {AdminPinProvider} from './components/AdminPinGate';
import {AdminView} from './components/AdminView';
import {AnalysesSupervisorView} from './components/AnalysesSupervisorView';
import {SCREEN_BANNERS, ScreenBanner} from './components/ScreenBanner';
import {AnalysisView} from './components/AnalysisView';
import type {RegisterClientLocationResult} from './components/AnalysisView';
import {
  InAppUpdateState,
  LoginView,
  ProfileView,
  UpdateDownloadModal,
} from './components/AuthAndProfileViews';
import {BasculeTollsView} from './components/BasculeTollsView';
import {ConfirmModal, ConfirmModalConfig} from './components/ConfirmModal';
import {DailyClosingView} from './components/DailyClosingView';
import {DispatchView} from './components/DispatchView';
import {MovementReportView} from './components/MovementReportView';
import {
  hasSeenMovementUpdate,
  markMovementUpdateSeen,
  MovementUpdateModal,
} from './components/MovementUpdateModal';
import {RepExitDetailsView} from './components/RepExitDetailsView';
import {
  BasculeTollIcon,
  ClientGpsIcon,
  DailyClosingIcon,
  DispatchSendIcon,
  ExtraShiftIcon,
  FleetAdminIcon,
  HeaderLogoutBadgeIcon,
  HeaderMoonBadgeIcon,
  HeaderProfileBadgeIcon,
  HeaderSunBadgeIcon,
  HeaderUpdateBadgeIcon,
  OilBeakerIcon,
  RecordsLedgerIcon,
  RouteAllowanceIcon,
  SettlementWalletIcon,
  TankerTruckIcon,
} from './components/FleetIcons';
import {FloatingAnnouncementStack} from './components/FloatingAnnouncementStack';
import {
  FormAssistProvider,
  KeyboardSuggestionDock,
  useFormAssist,
} from './components/FormAssist';
import {HomeLauncherView} from './components/HomeLauncherView';
import {TopBar} from './components/TopBar';
import {LocationsView} from './components/LocationsView';
import {RecordsView} from './components/RecordsView';
import {
  clearPinGuard,
  formatPinCountdown,
  pinLockRemainingMs,
  registerPinFailure,
} from './utils/pinGuard';
import {QueueDetailsPanel, QueueDetailLine} from './components/QueueDetailsPanel';
import {buildAnalysisClientSuggestions} from './utils/analysisClientSources';
import {
  DEVICE_STATE_UPDATED_EVENT,
  enqueueLedgerEntry,
  enqueueLedgerEntryDeleted,
  enqueueLedgerFixed,
  pullDeviceState,
  pushDeviceStateQueue,
} from './utils/deviceState';
import {SettlementView} from './components/SettlementView';
import {ExtraDayFormView, TripFormView} from './components/TripsAndExtraView';
import {
  AppState,
  BasculeTollEntry,
  BasculeTollLedger,
  ClientLocation,
  CloseDaySheetRecord,
  DailyClosingRecord,
  ExtraDay,
  MovementReport,
  QueuedMutation,
  RecordsSubView,
  TabId,
  Trip,
} from './types';
import {
  AnyBackupPayload,
  computeSafeMergeDiff,
  downloadBackupJson,
  parseAndValidateBackup,
  SafeMergeDiff,
  SheetsBackupPayload,
} from './utils/backupRestore';
import {
  buildCanonicalPlaceList,
  getDisplayRepName,
  normalizeArabicText,
  resolveCanonicalPlace,
} from './utils/arabicNormalize';
import {resolveDuplicateClientLocation} from './utils/clientLocationDedupe';
import {exportExtraDaysExcelReport, exportTripsExcelReport} from './utils/excelExport';
import {describeQueuedMutation} from './utils/queueDescribe';
import {
  migrateIsolatedSuggestions,
  pruneForeignTermsFromBucket,
  pruneLocationTermsFromOtherFields,
  resetLegacyAnalysisClientBucket,
} from './utils/suggestionStore';
import {loadAnalyses} from './utils/analysisStore';
import {flushPendingAnalyses} from './utils/analysisSync';
import {
  APP_CONFIG,
  PRIMARY_ADMIN_PHONE,
  apiGet,
  apiPost,
  compareAppVersions,
  extractLatLngFromMapsUrl,
  getCurrentAppVersion,
  getGpsCoordinatesWithFallback,
  getTodayDateString,
  isGpsPermissionDeniedError,
  newRequestId,
  normalizePhone,
  reverseGeocodePlace,
  sleep,
  syncSheetUrlSessionScope,
} from './utils/sheetsApi';

const BRAND_LOGO_URL = '/assets/aistudio/logo_a5e4a73f.PNG';

const EMPTY_STATE: AppState = {
  user: null,
  accounts: [],
  trips: [],
  extraDays: [],
  settlements: [],
  custodySettlements: [],
  closeDays: [],
  custodyBalances: {},
  monthlySummary: [],
  summaryMonth: getTodayDateString().slice(0, 7),
  adminKpis: null,
  savedPlaces: [],
  savedClients: [],
  clientLocations: [],
  tripCount: 0,
  tripAllowanceTotal: 0,
  extraCount: 0,
  pendingExtraCount: 0,
  pendingExtraIds: [],
  dispatches: [],
  dispatchesSupported: false,
  dispatchVehicles: [],
  dismissedDispatchVehicles: [],
  movementReports: [],
  queueVersion: 0,
  allowance: 50,
};

function loadCachedState(): AppState {
  syncSheetUrlSessionScope();
  try {
    const saved = JSON.parse(localStorage.getItem(APP_CONFIG.cacheKey) || 'null');
    if (saved && typeof saved === 'object') {
      delete saved.analyses;
      return {...EMPTY_STATE, ...saved};
    }
  } catch {
    // Ignore parse failures
  }
  return EMPTY_STATE;
}

function saveCachedStateSafe(nextState: AppState): void {
  try {
    localStorage.setItem(APP_CONFIG.cacheKey, JSON.stringify(nextState));
  } catch {
    // If localStorage is tight (e.g. saved photos), store a compact user snapshot so auth persists
    try {
      const compact: AppState = {
        ...EMPTY_STATE,
        user: nextState.user
          ? {...nextState.user, avatar: ''}
          : null,
        allowance: nextState.allowance,
        summaryMonth: nextState.summaryMonth,
        queueVersion: nextState.queueVersion,
        savedClients: nextState.savedClients.slice(0, 100),
        savedPlaces: nextState.savedPlaces.slice(0, 100),
      };
      localStorage.setItem(APP_CONFIG.cacheKey, JSON.stringify(compact));
    } catch {
      // Ignore unrecoverable quota failures
    }
  }
}

function loadMutationQueue(): QueuedMutation[] {
  try {
    const saved = JSON.parse(localStorage.getItem(APP_CONFIG.queueKey) || '[]');
    if (!Array.isArray(saved)) return [];
    return saved
      .filter(
        (item) => !(item.action === 'review_records' && item.payload?.type === 'trip')
      )
      .map((item) =>
        item && item.status === 'saving' ? {...item, status: 'queued' as const} : item
      );
  } catch {
    return [];
  }
}

function loadDailyClosings(): DailyClosingRecord[] {
  try {
    const raw = JSON.parse(localStorage.getItem(APP_CONFIG.dailyClosingKey) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

const EMPTY_BASCULE_LEDGER: BasculeTollLedger = {
  fixedCustody: 0,
  currentBalance: 0,
  entries: [],
};

function getBasculeLedgerKey(phone?: string): string {
  return `${APP_CONFIG.basculeTollsPrefix}${normalizePhone(phone) || 'default'}`;
}

function loadBasculeLedger(phone?: string): BasculeTollLedger {
  try {
    const raw = JSON.parse(
      localStorage.getItem(getBasculeLedgerKey(phone)) || 'null'
    );
    if (raw && typeof raw === 'object') {
      return {
        fixedCustody: Number(raw.fixedCustody || 0),
        currentBalance: Number(raw.currentBalance || 0),
        entries: Array.isArray(raw.entries) ? raw.entries : [],
      };
    }
  } catch {
    // Ignore parse errors
  }
  return EMPTY_BASCULE_LEDGER;
}

const NAV_STATE_STORAGE_KEY = 'tagaddod_last_nav_state_v1';

function readLaunchShortcut(): {openRepExits: boolean; autostartVoice: boolean} {
  try {
    const params = new URLSearchParams(window.location.search);
    const viewParam = params.get('view');
    const autostartParam = params.get('autostart');
    return {
      openRepExits: viewParam === 'rep-exits',
      autostartVoice: autostartParam === '1' || autostartParam === 'true',
    };
  } catch {
    return {openRepExits: false, autostartVoice: false};
  }
}

function loadSavedNavState(cachedUser: AppState['user']): {
  view: 'app' | 'profile';
  activeTab: TabId;
  recordsSubView: RecordsSubView;
} {
  const fallback = {
    view: 'app' as const,
    activeTab: 'homeTab' as TabId,
    recordsSubView: 'home' as RecordsSubView,
  };
  try {
    const token = localStorage.getItem(APP_CONFIG.sessionKey);
    const shortcut = readLaunchShortcut();
    if (shortcut.openRepExits && cachedUser && token && cachedUser.role === 'admin') {
      return {
        view: 'app',
        activeTab: 'repExitDetailsTab',
        recordsSubView: 'home',
      };
    }
    if (!cachedUser || !token) return fallback;
    const raw = localStorage.getItem(NAV_STATE_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (parsed?.view === 'app' && parsed?.activeTab === 'analysisTab') {
      return {
        view: 'app',
        activeTab: 'analysisTab',
        recordsSubView: 'home',
      };
    }
    return fallback;
  } catch {
    return fallback;
  }
}

const THEME_OVERRIDE_KEY = 'tagaddod_theme_override_v1';

function getScheduledTheme(now = new Date()): 'light' | 'dark' {
  const hour = now.getHours();
  return hour >= 6 && hour < 17 ? 'light' : 'dark';
}

function getThemePeriodKey(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const h = now.getHours();
  if (h >= 6 && h < 17) return `${y}-${m}-${d}:day`;
  if (h >= 17) return `${y}-${m}-${d}:night`;
  const prev = new Date(now);
  prev.setDate(prev.getDate() - 1);
  return `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}-${String(prev.getDate()).padStart(2, '0')}:night`;
}

function loadEffectiveTheme(): 'light' | 'dark' {
  const now = new Date();
  const currentPeriod = getThemePeriodKey(now);
  try {
    const raw = localStorage.getItem(THEME_OVERRIDE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.period === currentPeriod && (parsed.mode === 'light' || parsed.mode === 'dark')) {
        return parsed.mode;
      }
    }
  } catch {
    // Ignore corrupt override
  }
  return getScheduledTheme(now);
}

function AppContent() {
  const formAssist = useFormAssist();
  const keyboardOpen = Boolean(formAssist?.keyboardOpen);

  const [state, setState] = useState<AppState>(loadCachedState);
  const [mutationQueue, setMutationQueue] = useState<QueuedMutation[]>(loadMutationQueue);
  const [dailyClosings, setDailyClosings] = useState<DailyClosingRecord[]>(loadDailyClosings);
  const [basculeLedger, setBasculeLedger] = useState<BasculeTollLedger>(() =>
    loadBasculeLedger(loadCachedState().user?.phone)
  );
  const [themeMode, setThemeMode] = useState<'light' | 'dark'>(loadEffectiveTheme);

  const handleToggleTheme = useCallback(() => {
    setThemeMode((prev) => {
      const next: 'light' | 'dark' = prev === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem(
          THEME_OVERRIDE_KEY,
          JSON.stringify({period: getThemePeriodKey(), mode: next})
        );
      } catch {
        // Ignore storage quota
      }
      return next;
    });
  }, []);

  useEffect(() => {
    const syncScheduledTheme = () => {
      const next = loadEffectiveTheme();
      setThemeMode((prev) => (prev === next ? prev : next));
    };
    const intervalId = window.setInterval(syncScheduledTheme, 60000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') syncScheduledTheme();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const [initialNav] = useState(() => loadSavedNavState(state.user));
  const pendingShortcutRef = useRef(readLaunchShortcut());
  const [autoStartVoice, setAutoStartVoice] = useState(false);
  const [view, setView] = useState<'app' | 'auth' | 'profile'>(initialNav.view);
  const [activeTab, setActiveTab] = useState<TabId>(initialNav.activeTab);
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);
  const [movementUpdateSeenKey, setMovementUpdateSeenKey] = useState('');
  const [headerHidden, setHeaderHidden] = useState(false);
  const lastScrollYRef = useRef(0);
  const [recordsSubView, setRecordsSubView] = useState<RecordsSubView>(initialNav.recordsSubView);

  // --- Hardware / browser back: keep one history entry per in-app screen ---
  // Every navigation state change (tab, auth/profile view, records sub-view, more sheet)
  // gets its own entry, so the phone's back button walks the app one step at a time
  // instead of leaving it. Leaving is still allowed from the root (الرئيسية).
  const navSnapshotRef = useRef({
    tab: activeTab,
    view,
    sub: recordsSubView,
    more: moreSheetOpen,
  });
  const skipNextHistoryPushRef = useRef(false);

  useEffect(() => {
    const snapshot = {tab: activeTab, view, sub: recordsSubView, more: moreSheetOpen};
    const prev = navSnapshotRef.current;
    navSnapshotRef.current = snapshot;
    if (
      prev.tab === snapshot.tab &&
      prev.view === snapshot.view &&
      prev.sub === snapshot.sub &&
      prev.more === snapshot.more
    ) {
      return;
    }
    if (skipNextHistoryPushRef.current) {
      skipNextHistoryPushRef.current = false;
      return;
    }
    window.history.pushState(snapshot, '');
  }, [activeTab, view, recordsSubView, moreSheetOpen]);

  useEffect(() => {
    // The entry underneath everything is the root, so a restored deep screen still has
    // somewhere to go back to and the first back press never exits the app from mid-flow.
    const root = {tab: 'homeTab' as TabId, view: 'app' as const, sub: 'home' as RecordsSubView, more: false};
    window.history.replaceState(root, '');
    const current = navSnapshotRef.current;
    if (
      current.tab !== root.tab ||
      current.view !== root.view ||
      current.sub !== root.sub ||
      current.more
    ) {
      window.history.pushState(current, '');
    }

    const onPopState = (event: PopStateEvent) => {
      const next = event.state as
        | {tab: TabId; view: 'app' | 'auth' | 'profile'; sub: RecordsSubView; more: boolean}
        | null;
      // No app state left in this entry: the browser is leaving the app (allowed at the root).
      if (!next || typeof next.tab !== 'string') return;
      const current = navSnapshotRef.current;
      if (
        next.tab === current.tab &&
        next.view === current.view &&
        next.sub === current.sub &&
        next.more === current.more
      ) {
        return;
      }
      skipNextHistoryPushRef.current = true;
      setView(next.view);
      setRecordsSubView(next.sub);
      setMoreSheetOpen(next.more);
      setActiveTab(next.tab);
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
  const [online, setOnline] = useState<boolean>(navigator.onLine);

  useEffect(() => {
    setHeaderHidden(false);
    lastScrollYRef.current = typeof window !== 'undefined' ? window.scrollY : 0;
  }, [view, activeTab, recordsSubView]);

  useEffect(() => {
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(() => {
        const y = Math.max(0, window.scrollY || document.documentElement.scrollTop || 0);
        const delta = y - lastScrollYRef.current;
        if (y <= 16 || moreSheetOpen) {
          setHeaderHidden(false);
        } else if (delta > 6 && y > 56) {
          setHeaderHidden(true);
        } else if (delta < -6) {
          setHeaderHidden(false);
        }
        if (Math.abs(delta) >= 6 || y <= 16) {
          lastScrollYRef.current = y;
        }
        ticking = false;
      });
    };
    window.addEventListener('scroll', onScroll, {passive: true});
    return () => window.removeEventListener('scroll', onScroll);
  }, [moreSheetOpen]);

  const [currentPage, setCurrentPage] = useState(1);
  const [extraCurrentPage, setExtraCurrentPage] = useState(1);
  const [summaryMonth, setSummaryMonth] = useState(getTodayDateString().slice(0, 7));

  const [loginBusy, setLoginBusy] = useState(false);
  const [firstLoginMode, setFirstLoginMode] = useState(false);
  // The phone the server said needs its first PIN. Shown locked on the setup
  // screen and sent as-is, so the PIN can only ever be created for that account.
  const [firstLoginPhone, setFirstLoginPhone] = useState('');
  const [recordsSyncReady, setRecordsSyncReady] = useState(false);
  const [recordsSyncBusy, setRecordsSyncBusy] = useState(false);
  const [recordsSyncError, setRecordsSyncError] = useState('');
  const [recordsLastUpdate, setRecordsLastUpdate] = useState(() => {
    try {
      return localStorage.getItem('tagaddod_last_sync_time') || '';
    } catch {
      return '';
    }
  });
  const [syncStatusMessage, setSyncStatusMessage] = useState('حالة المزامنة جاهزة.');

  const [queuePanelOpen, setQueuePanelOpen] = useState(false);
  const [toast, setToast] = useState<{
    message: string;
    kind: 'info' | 'success' | 'warning' | 'error';
    actionLabel?: string;
    onAction?: () => void;
  } | null>(null);
  const [sheetTasks, setSheetTasks] = useState<
    {id: string; kind: 'pull' | 'write' | 'fetch'; label: string}[]
  >([]);
  const toastTimerRef = useRef<number | null>(null);
  const queueSyncBusyRef = useRef(false);
  const mutationChainRef = useRef<Promise<any>>(Promise.resolve());
  const stateRef = useRef(state);
  const queueRef = useRef(mutationQueue);
  const inFlightPullRef = useRef<Promise<boolean> | null>(null);
  const hasWarnedBeforeUnloadRef = useRef(false);
  const hasShownThreeStrikeAlertRef = useRef(false);
  const retryAllFailedRef = useRef<() => void>(() => {});

  const [updateState, setUpdateState] = useState<InAppUpdateState | null>(null);
  const [confirmModal, setConfirmModal] = useState<ConfirmModalConfig | null>(null);
  const [tripHistoryCache, setTripHistoryCache] = useState<{
    phone: string;
    places: string[];
    clients: string[];
  }>({phone: '', places: [], clients: []});
  const tripHistoryLoadedForRef = useRef<string>('');
  const pendingApkRef = useRef<{url: string; version: string} | null>(null);
  const [dismissedTripReminderKey, setDismissedTripReminderKey] = useState('');

  const TRIP_REMINDER_SEEN_KEY = 'tagaddod_trip_reminder_seen_v1';
  const TRIP_SUGGESTION_CACHE_KEY = 'tagaddod_trip_suggestion_cache_v1';

  useEffect(() => {
    migrateIsolatedSuggestions();
    pruneLocationTermsFromOtherFields();
    resetLegacyAnalysisClientBucket();
  }, []);

  const hasSeenTripReminderToday = (key: string): boolean => {
    if (!key) return false;
    try {
      const raw = localStorage.getItem(TRIP_REMINDER_SEEN_KEY);
      if (!raw) return false;
      const map = JSON.parse(raw);
      return Boolean(map && typeof map === 'object' && map[key] === true);
    } catch {
      return false;
    }
  };

  const markTripReminderSeenToday = (key: string): void => {
    if (!key) return;
    try {
      const raw = localStorage.getItem(TRIP_REMINDER_SEEN_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      const prev = parsed && typeof parsed === 'object' ? parsed : {};
      const todayPrefix = `${key.split(':')[0]}:`;
      const next: Record<string, boolean> = {};
      for (const [k, v] of Object.entries(prev)) {
        if (k.startsWith(todayPrefix) && v === true) {
          next[k] = true;
        }
      }
      next[key] = true;
      localStorage.setItem(TRIP_REMINDER_SEEN_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  };

  useEffect(() => {
    stateRef.current = state;
    saveCachedStateSafe(state);
  }, [state]);

  useEffect(() => {
    try {
      const hasValidSession = Boolean(
        state.user && localStorage.getItem(APP_CONFIG.sessionKey)
      );
      if (!hasValidSession) {
        localStorage.removeItem(NAV_STATE_STORAGE_KEY);
        return;
      }
      if (view === 'app' && activeTab === 'analysisTab') {
        localStorage.setItem(
          NAV_STATE_STORAGE_KEY,
          JSON.stringify({view: 'app', activeTab: 'analysisTab', recordsSubView: 'home'})
        );
      } else {
        localStorage.removeItem(NAV_STATE_STORAGE_KEY);
      }
    } catch {
      // Ignore storage quota failures
    }
  }, [state.user, view, activeTab]);

  useEffect(() => {
    queueRef.current = mutationQueue;
    try {
      localStorage.setItem(APP_CONFIG.queueKey, JSON.stringify(mutationQueue));
    } catch {
      // Ignore quota
    }
  }, [mutationQueue]);

  useEffect(() => {
    try {
      localStorage.setItem(APP_CONFIG.dailyClosingKey, JSON.stringify(dailyClosings));
    } catch {
      // Ignore quota
    }
  }, [dailyClosings]);

  useEffect(() => {
    setBasculeLedger(loadBasculeLedger(state.user?.phone));
  }, [state.user?.phone]);

  useEffect(() => {
    const onDeviceStateUpdated = (evt: Event) => {
      const keys = (evt as CustomEvent<{keys?: string[]}>)?.detail?.keys;
      if (!Array.isArray(keys)) return;
      if (keys.some((k) => k.startsWith('ledger:') || k.startsWith('ledgerFixed:'))) {
        setBasculeLedger(loadBasculeLedger(stateRef.current.user?.phone));
      }
    };
    window.addEventListener(DEVICE_STATE_UPDATED_EVENT, onDeviceStateUpdated);
    return () => {
      window.removeEventListener(DEVICE_STATE_UPDATED_EVENT, onDeviceStateUpdated);
    };
  }, []);

  const updateBasculeLedger = useCallback(
    (updater: (prev: BasculeTollLedger) => BasculeTollLedger) => {
      const storageKey = getBasculeLedgerKey(stateRef.current.user?.phone);
      setBasculeLedger((prev) => {
        const next = updater(prev);
        try {
          localStorage.setItem(storageKey, JSON.stringify(next));
        } catch {
          // Ignore quota
        }
        return next;
      });
    },
    []
  );

  useEffect(() => {
    const root = document.documentElement;
    if (themeMode === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    localStorage.setItem(APP_CONFIG.themeKey, themeMode);
  }, [themeMode]);

  useLayoutEffect(() => {
    const resetTop = () => {
      window.scrollTo({top: 0, left: 0, behavior: 'auto'});
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    };
    resetTop();
    const rafId = window.requestAnimationFrame(resetTop);
    return () => window.cancelAnimationFrame(rafId);
  }, [activeTab, view, recordsSubView]);

  const showToast = useCallback(
    (
      message: string,
      kind: 'info' | 'success' | 'warning' | 'error' = 'info',
      duration = 3000,
      action?: {label: string; onClick: () => void}
    ) => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
      setToast({
        message,
        kind,
        actionLabel: action?.label,
        onAction: action?.onClick,
      });
      if (duration > 0) {
        toastTimerRef.current = window.setTimeout(() => setToast(null), duration);
      }
    },
    []
  );

  const startSheetTask = useCallback(
    (kind: 'pull' | 'write' | 'fetch', label: string): string => {
      const id = `sheet_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setSheetTasks((prev) => [...prev, {id, kind, label}]);
      return id;
    },
    []
  );

  const updateSheetTaskLabel = useCallback((id: string, label: string) => {
    setSheetTasks((prev) => prev.map((t) => (t.id === id ? {...t, label} : t)));
  }, []);

  const finishSheetTask = useCallback((id: string) => {
    setSheetTasks((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const sessionToken = () => localStorage.getItem(APP_CONFIG.sessionKey) || '';
  const isAdmin = state.user?.role === 'admin';

  useEffect(() => {
    const shortcut = pendingShortcutRef.current;
    if (!shortcut.openRepExits) return;

    const token = sessionToken();
    if (!state.user) {
      if (!token) {
        setView('auth');
      }
      return;
    }

    pendingShortcutRef.current = {openRepExits: false, autostartVoice: false};
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('view');
      url.searchParams.delete('autostart');
      window.history.replaceState(
        window.history.state,
        '',
        url.pathname + url.search + url.hash
      );
    } catch {
      // تجاهل أخطاء تحديث الرابط
    }

    if (!isAdmin) {
      showToast('هذه الصفحة متاحة للمشرف فقط.', 'error');
      return;
    }

    setView('app');
    setActiveTab('repExitDetailsTab');
    if (shortcut.autostartVoice) {
      setAutoStartVoice(true);
    }
    void pullState(false);
  }, [isAdmin, state.user]);
  // The analyses screen is for the supervisor account only.
  const isSupervisor =
    isAdmin && normalizePhone(state.user?.phone) === PRIMARY_ADMIN_PHONE;

  const queueServerMutation = useCallback(<T,>(action: () => Promise<T>): Promise<T> => {
    const next = mutationChainRef.current.then(action, action);
    mutationChainRef.current = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }, []);

  const pullState = useCallback(
    async (
      showMessage = false,
      overrides?: {tripPage?: number; extraPage?: number; summaryMonth?: string}
    ): Promise<boolean> => {
      const requestToken = sessionToken();
      if (!requestToken) {
        setRecordsSyncReady(false);
        setRecordsSyncBusy(false);
        setRecordsSyncError('الجلسة غير نشطة.');
        return false;
      }
      if (!navigator.onLine) {
        setRecordsSyncReady(false);
        setRecordsSyncBusy(false);
        setRecordsSyncError('أنت غير متصل بالإنترنت.');
        if (showMessage) {
          showToast('أنت غير متصل. يتم عرض آخر بيانات محفوظة على هذا الجهاز.', 'warning');
        }
        return false;
      }

      let run!: Promise<boolean>;
      run = (async () => {
        const pullTaskId = startSheetTask(
          'pull',
          'جاري تجميع وتحديث البيانات من Google Sheets...'
        );
        setRecordsSyncBusy(true);
        setRecordsSyncError('');
        try {
          const response = await apiPost<any>(
            'get_state',
            {
              tripPage: overrides?.tripPage ?? currentPage,
              extraPage: overrides?.extraPage ?? extraCurrentPage,
              summaryMonth: overrides?.summaryMonth ?? summaryMonth,
            },
            requestToken
          );
          if (!response?.ok || !response.data?.user) {
            throw new Error(response?.error || 'تعذر تحميل البيانات.');
          }
          // Ignore stale response if user logged out or switched session while request was in flight
          if (sessionToken() !== requestToken) {
            return false;
          }
          const data = response.data;
          if (
            Number(data.queueVersion) < 3 ||
            !Array.isArray(data.monthlySummary) ||
            !Array.isArray(data.settlements)
          ) {
            throw new Error(
              'نسخة Google Apps Script المنشورة قديمة. حدّث Code.gs وانشر إصدارًا جديدًا.'
            );
          }

          const trips: Trip[] = (Array.isArray(data.trips) ? data.trips : []).sort(
            (a: Trip, b: Trip) =>
              String(b.date || '').localeCompare(String(a.date || '')) ||
              String(b.id || '').localeCompare(String(a.id || ''))
          );
          const extraDays: ExtraDay[] = (
            Array.isArray(data.extraDays) ? data.extraDays : []
          ).map((item: ExtraDay) => ({...item, status: item.status || 'pending'}));
          const pendingExtraDays = extraDays.filter((item) => item.status === 'pending');

          const nextCustodyBalances: Record<string, number> =
            data.custodyBalances && typeof data.custodyBalances === 'object'
              ? data.custodyBalances
              : {};

          const nextState: AppState = {
            user: data.user,
            accounts: Array.isArray(data.accounts) ? data.accounts : [],
            trips,
            extraDays,
            settlements: Array.isArray(data.settlements) ? data.settlements : [],
            custodySettlements: Array.isArray(data.custodySettlements)
              ? data.custodySettlements
              : [],
            closeDays: Array.isArray(data.closeDays) ? data.closeDays : [],
            custodyBalances: nextCustodyBalances,
            monthlySummary: Array.isArray(data.monthlySummary) ? data.monthlySummary : [],
            summaryMonth: String(data.summaryMonth || summaryMonth),
            adminKpis: data.adminKpis || null,
            savedPlaces: Array.isArray(data.savedPlaces) ? data.savedPlaces : [],
            savedClients: Array.isArray(data.savedClients) ? data.savedClients : [],
            clientLocations: Array.isArray(data.clientLocations) ? data.clientLocations : [],
            tripCount: Number(data.tripCount == null ? trips.length : data.tripCount),
            tripAllowanceTotal: Number(data.tripAllowanceTotal || 0),
            extraCount: Number(data.extraCount == null ? extraDays.length : data.extraCount),
            pendingExtraCount: Number(
              data.pendingExtraCount == null
                ? pendingExtraDays.length
                : data.pendingExtraCount
            ),
            pendingExtraIds: Array.isArray(data.pendingExtraIds) ? data.pendingExtraIds : [],
            dispatches: Array.isArray(data.dispatches) ? data.dispatches : [],
            dispatchesSupported: Array.isArray(data.dispatches),
            dispatchVehicles: Array.isArray(data.dispatchVehicles)
              ? data.dispatchVehicles
              : [],
            dismissedDispatchVehicles: Array.isArray(data.dismissedDispatchVehicles)
              ? data.dismissedDispatchVehicles
              : [],
            movementReports: Array.isArray(data.movementReports)
              ? data.movementReports
              : [],
            queueVersion: Number(data.queueVersion) || 0,
            allowance: Number.isFinite(Number(data.allowance)) ? Number(data.allowance) : 50,
          };
          stateRef.current = nextState;
          saveCachedStateSafe(nextState);
          setState(nextState);

          // Sync user's custody balance from Google Sheets when no local custody mutation is queued
          const userPhone = normalizePhone(data.user?.phone);
          const hasPendingCustody = queueRef.current.some(
            (q) =>
              normalizePhone(q.userPhone) === userPhone &&
              q.action === 'add_settlement' &&
              q.payload?.isCustody === true &&
              q.status === 'queued'
          );
          if (
            !hasPendingCustody &&
            userPhone &&
            Object.prototype.hasOwnProperty.call(nextCustodyBalances, userPhone) &&
            Number.isFinite(Number(nextCustodyBalances[userPhone]))
          ) {
            const serverBal = Number(nextCustodyBalances[userPhone]);
            setBasculeLedger((prev) => {
              if (prev.currentBalance === serverBal) return prev;
              const next = {...prev, currentBalance: serverBal};
              try {
                localStorage.setItem(getBasculeLedgerKey(userPhone), JSON.stringify(next));
              } catch {
                // Ignore quota
              }
              return next;
            });
          }
          setRecordsSyncReady(true);
          setRecordsSyncError('');
          const timeStr = new Date().toLocaleTimeString('ar-EG', {
            hour: '2-digit',
            minute: '2-digit',
            hour12: true,
          });
          setRecordsLastUpdate(timeStr);
          try {
            localStorage.setItem('tagaddod_last_sync_time', timeStr);
          } catch {
            // Ignore quota
          }
          setSyncStatusMessage(`تم التحديث بنجاح (${timeStr})`);
          if (showMessage) {
            showToast('تم تحديث البيانات من Google Sheets.', 'success');
          }
          void pullDeviceState();
          return true;
        } catch (error: any) {
          const msg = error?.message || 'تعذر تحميل بيانات الحساب من Google Sheets.';
          setRecordsSyncReady(false);
          setRecordsSyncError(msg);
          setSyncStatusMessage(msg);
          if (
            (msg.startsWith('انتهت الجلسة') || msg === 'الحساب غير موجود.') &&
            sessionToken() === requestToken
          ) {
            localStorage.removeItem(APP_CONFIG.sessionKey);
            localStorage.removeItem(NAV_STATE_STORAGE_KEY);
            setState((prev) => ({...prev, user: null, accounts: [], trips: []}));
            setView('app');
            setActiveTab('homeTab');
            setRecordsSubView('home');
            showToast('انتهت الجلسة. سجل الدخول مرة أخرى.', 'warning', 6000);
          } else if (showMessage) {
            showToast(msg, 'error', 5000);
          }
          return false;
        } finally {
          finishSheetTask(pullTaskId);
          setRecordsSyncBusy(false);
          if (inFlightPullRef.current === run) {
            inFlightPullRef.current = null;
          }
        }
      })();

      inFlightPullRef.current = run;
      return run;
    },
    [currentPage, extraCurrentPage, finishSheetTask, showToast, startSheetTask, summaryMonth]
  );

  const getQueuedActionActiveLabel = useCallback(
    (action: string, payload: Record<string, any> = {}): string => {
      if (action === 'review_records') {
        return payload?.status === 'approved'
          ? 'جاري تسجيل الموافقة على اليوم الإضافي في Google Sheets...'
          : 'جاري تسجيل رفض اليوم الإضافي في Google Sheets...';
      }
      if (action === 'add_trip') return 'جاري تسجيل بدل السفر في Google Sheets...';
      if (action === 'add_extra_day') return 'جاري تسجيل اليوم الإضافي في Google Sheets...';
      if (action === 'add_close_day') return 'جاري حفظ تقفيل اليوم في Google Sheets...';
      if (action === 'add_settlement') {
        return payload?.isCustody
          ? 'جاري حفظ مصاريف العهدة في Google Sheets...'
          : 'جاري حفظ التسوية في Google Sheets...';
      }
      if (action === 'add_location') return 'جاري حفظ موقع العميل في Google Sheets...';
      if (action === 'delete_location') return 'جاري حذف موقع العميل من Google Sheets...';
      if (action === 'add_dispatch') return 'جاري حفظ حركة السيارة في Google Sheets...';
      if (action === 'save_dispatch_vehicle') return 'جاري حفظ بيانات العربية والسائق في Google Sheets...';
      if (action === 'delete_dispatch_vehicle') return 'جاري حذف العربية من Google Sheets...';
      return 'جاري إرسال الطلب إلى Google Sheets...';
    },
    []
  );

  const getQueuedActionShortLabel = useCallback(
    (action: string, payload: Record<string, any> = {}): string => {
      if (action === 'review_records') {
        return payload?.status === 'approved'
          ? 'موافقة على يوم إضافي'
          : 'رفض يوم إضافي';
      }
      if (action === 'add_trip') return 'تسجيل بدل السفر';
      if (action === 'add_extra_day') return 'تسجيل يوم إضافي';
      if (action === 'add_close_day') return 'حفظ تقفيل اليوم';
      if (action === 'add_settlement') {
        return payload?.isCustody ? 'حفظ مصاريف العهدة' : 'حفظ التسوية';
      }
      if (action === 'add_location') return 'حفظ موقع العميل';
      if (action === 'delete_location') return 'حذف موقع عميل';
      if (action === 'add_dispatch') return 'حفظ حركة السيارة';
      if (action === 'save_dispatch_vehicle') return 'حفظ بيانات عربية';
      if (action === 'delete_dispatch_vehicle') return 'حذف بيانات عربية';
      return 'تنفيذ الإجراء';
    },
    []
  );

  const getRunActionLabel = useCallback((action: string): string => {
    switch (action) {
      case 'delete_trip':
        return 'جاري حذف الرحلة من Google Sheets...';
      case 'delete_extra_day':
        return 'جاري حذف اليوم الإضافي من Google Sheets...';
      case 'delete_location':
        return 'جاري حذف موقع العميل من Google Sheets...';
      case 'delete_dispatch':
        return 'جاري حذف حركة السيارة من Google Sheets...';
      case 'set_allowance':
        return 'جاري حفظ بدل السفر في Google Sheets...';
      case 'add_account':
        return 'جاري إضافة الحساب في Google Sheets...';
      case 'reset_password':
        return 'جاري إعادة تعيين كلمة السر في Google Sheets...';
      case 'delete_account':
        return 'جاري حذف الحساب من Google Sheets...';
      default:
        return 'جاري تنفيذ الإجراء في Google Sheets...';
    }
  }, []);

  const syncMutationQueue = useCallback(async (): Promise<boolean> => {
    const token = sessionToken();
    const activeUser = stateRef.current.user;
    if (queueSyncBusyRef.current || !navigator.onLine || !token || !activeUser) {
      return false;
    }
    const ownerPhone = normalizePhone(activeUser.phone);
    const hasQueued = queueRef.current.some(
      (item) => normalizePhone(item.userPhone) === ownerPhone && item.status === 'queued'
    );
    if (!hasQueued) return false;
    if (Number(stateRef.current.queueVersion) < 3) {
      showToast(
        'التسجيلات محفوظة على التليفون. حدّث التطبيق الأول عشان تتسجل في الشيت.',
        'error',
        8000
      );
      return false;
    }

    queueSyncBusyRef.current = true;
    let didSync = false;
    try {
      // If Google Sheets is currently collecting data, wait cleanly so stale pull results never overwrite writes
      if (inFlightPullRef.current) {
        await inFlightPullRef.current.catch(() => false);
      }

      while (navigator.onLine) {
        const item = queueRef.current.find(
          (q) => normalizePhone(q.userPhone) === ownerPhone && q.status === 'queued'
        );
        if (!item) break;

        const savingQueue = queueRef.current.map((q) =>
          q.requestId === item.requestId
            ? {...q, status: 'saving' as const, hasAttempted: true, error: ''}
            : q
        );
        queueRef.current = savingQueue;
        setMutationQueue(savingQueue);

        const taskId = startSheetTask(
          'write',
          getQueuedActionActiveLabel(item.action, item.payload)
        );
        try {
          const hasCloseDayImages =
            item.action === 'add_close_day' &&
            Array.isArray(item.payload?.invoiceImages) &&
            item.payload.invoiceImages.length > 0;
          const isCustodyWithImages =
            item.action === 'add_settlement' &&
            item.payload?.isCustody === true &&
            Array.isArray(item.payload?.expenses) &&
            item.payload.expenses.some(
              (exp: any) => Array.isArray(exp?.proofImages) && exp.proofImages.length > 0
            );
          let payloadToSend =
            item.action === 'add_dispatch'
              ? {
                  ...item.payload,
                  routeFrom:
                    String(item.payload?.routeFrom || '').trim() ||
                    String(item.payload?.routeTo || '').trim(),
                  routeTo:
                    String(item.payload?.routeTo || '').trim() ||
                    String(item.payload?.routeFrom || '').trim(),
                }
              : item.payload;

          if (item.action === 'add_location') {
            const rawLat = Number(payloadToSend?.lat);
            const rawLng = Number(payloadToSend?.lng);
            let coords =
              Number.isFinite(rawLat) &&
              Number.isFinite(rawLng) &&
              payloadToSend?.lat !== '' &&
              payloadToSend?.lng !== ''
                ? {lat: rawLat, lng: rawLng}
                : extractLatLngFromMapsUrl(payloadToSend?.mapsUrl);

            // Queued with no fix (the rep's GPS or network was down when he tapped): read one
            // now, so the entry leaves the moment a fix and the network are both available.
            if (!coords) {
              try {
                coords = await getGpsCoordinatesWithFallback();
              } catch (gpsError: any) {
                const reason =
                  gpsError?.message?.trim() ||
                  'معرفناش نقرا موقع الجهاز. افتح الموقع الجغرافي (GPS) وحاول تاني.';
                const failure: Error & {isBusinessError?: boolean} = new Error(reason);
                // A refused permission or a switched-off GPS will not fix itself, so it lands
                // in the queue panel with the reason instead of retrying forever.
                failure.isBusinessError = isGpsPermissionDeniedError(gpsError);
                throw failure;
              }
              const filledPayload = {
                ...payloadToSend,
                lat: String(coords.lat),
                lng: String(coords.lng),
                mapsUrl: `https://www.google.com/maps?q=${coords.lat},${coords.lng}`,
              };
              payloadToSend = filledPayload;
              const filledQueue = queueRef.current.map((q) =>
                q.requestId === item.requestId ? {...q, payload: filledPayload} : q
              );
              queueRef.current = filledQueue;
              setMutationQueue(filledQueue);
            }

            if (!String(payloadToSend?.place || '').trim()) {
              const resolvedPlace = await reverseGeocodePlace(coords.lat, coords.lng).catch(
                () => ''
              );
              if (resolvedPlace) {
                const updatedPayload = {
                  ...payloadToSend,
                  place: resolvedPlace.slice(0, 150),
                };
                payloadToSend = updatedPayload;
                const updatedQueue = queueRef.current.map((q) =>
                  q.requestId === item.requestId ? {...q, payload: updatedPayload} : q
                );
                queueRef.current = updatedQueue;
                setMutationQueue(updatedQueue);
              }
            }
          }
          const result = await queueServerMutation(() =>
            apiPost<any>(
              item.action,
              payloadToSend,
              token,
              item.requestId,
              isCustodyWithImages || hasCloseDayImages
                ? {sendTimeoutMs: 45000, maxPollAttempts: 45}
                : undefined
            )
          );
          const afterSuccess = queueRef.current.filter((q) => q.requestId !== item.requestId);
          queueRef.current = afterSuccess;
          setMutationQueue(afterSuccess);
          didSync = true;

          // A location save that filled in a record which had no area yet replaces the old row.
          // The old row is removed only now, after the new one landed, so nothing is ever lost.
          const replaceLocationId = String(
            item.action === 'add_location' ? item.payload?.replaceLocationId || '' : ''
          ).trim();
          if (replaceLocationId) {
            const cleanupItem: QueuedMutation = {
              requestId: newRequestId(),
              action: 'delete_location',
              payload: {id: replaceLocationId},
              userPhone: normalizePhone(activeUser.phone),
              createdAt: new Date().toISOString(),
              status: 'queued',
              error: '',
              hasAttempted: false,
              failCount: 0,
              queuedOffline: false,
            };
            queueRef.current = [...queueRef.current, cleanupItem];
            setMutationQueue(queueRef.current);
          }

          const wasBackground = Boolean(item.queuedOffline || (item.failCount || 0) > 0);
          if (item.action === 'review_records' && Array.isArray(result.updatedIds)) {
            const verb = item.payload.status === 'approved' ? 'قبول' : 'رفض';
            showToast(`تم ${verb} ${result.updatedCount || 0} سجل في الشيت ✓`, 'success', 3000);
          } else {
            showToast(
              wasBackground ? 'اتسجلت عملية في الشيت ✓' : 'تم التسجيل في الشيت ✓',
              'success',
              3000
            );
          }
        } catch (error: any) {
          const msg = error?.message || '';
          const isAuthExpired =
            msg.startsWith('انتهت الجلسة') || msg === 'الحساب غير موجود.';
          if (isAuthExpired) {
            if (sessionToken() === token) {
              localStorage.removeItem(APP_CONFIG.sessionKey);
              localStorage.removeItem(NAV_STATE_STORAGE_KEY);
              setState((prev) => ({...prev, user: null, accounts: [], trips: []}));
              setView('app');
              setActiveTab('homeTab');
              setRecordsSubView('home');
              showToast('سجل الدخول تاني عشان التسجيلات المحفوظة تتبعت للشيت.', 'warning', 7000);
            }
            break;
          }
          const isTransient =
            !error?.isBusinessError &&
            (!navigator.onLine ||
              !error?.code ||
              /تعذر تأكيد|انتهت مهلة|انقطع الإنترنت|تعذر الاتصال|لم يصل تأكيد|راجع السجل|راجع سجل|failed to fetch|network|abort|timeout|load failed/i.test(
                msg
              ));
          const nextFailCount = (item.failCount || 0) + 1;
          const shouldMarkFailed = !isTransient || nextFailCount >= 3;
          const afterFail = queueRef.current.map((q) =>
            q.requestId === item.requestId
              ? {
                  ...q,
                  status: shouldMarkFailed ? ('failed' as const) : ('queued' as const),
                  failCount: nextFailCount,
                  error: msg,
                }
              : q
          );
          queueRef.current = afterFail;
          setMutationQueue(afterFail);
          if (shouldMarkFailed) {
            if (!hasShownThreeStrikeAlertRef.current) {
              hasShownThreeStrikeAlertRef.current = true;
              showToast('فيه سجل مش عارف يتسجل، اتأكد من النت', 'error', 0, {
                label: 'حاول تاني',
                onClick: () => retryAllFailedRef.current(),
              });
            }
          } else {
            // Silent retry on next reconnect / visibility / interval
            break;
          }
        } finally {
          finishSheetTask(taskId);
        }
      }
      if (didSync) {
        await pullState(false);
      }
      return didSync;
    } finally {
      queueSyncBusyRef.current = false;
    }
  }, [
    finishSheetTask,
    getQueuedActionActiveLabel,
    pullState,
    queueServerMutation,
    showToast,
    startSheetTask,
  ]);

  const enqueueMutation = useCallback(
    (action: string, payload: Record<string, any>): boolean => {
      const activeUser = stateRef.current.user;
      if (!activeUser) {
        setView('auth');
        return false;
      }
      let payloadToQueue = payload;
      if (action === 'add_location') {
        const duplicateResult = resolveDuplicateClientLocation(
          payload,
          activeUser,
          queueRef.current,
          stateRef.current.clientLocations
        );
        if (duplicateResult.kind === 'unchanged') {
          showToast('موقع العميل ده محفوظ بالفعل ✓', 'info', 3000);
          return true;
        }
        if (duplicateResult.kind === 'updated-pending') {
          queueRef.current = duplicateResult.nextQueue;
          setMutationQueue(duplicateResult.nextQueue);
          showToast('تم تحديث موقع العميل ✓', 'success', 3000);
          return true;
        }
        if (duplicateResult.kind === 'replaced') {
          payloadToQueue = duplicateResult.payload;
        }
        if (duplicateResult.kind === 'confirm-replace') {
          showToast(duplicateResult.message, 'warning', 8000, {
            label: 'غيّر الموقع',
            onClick: () => {
              setToast(null);
              enqueueMutation('add_location', duplicateResult.payload);
            },
          });
          return false;
        }
        if (duplicateResult.kind === 'blocked') {
          showToast(duplicateResult.message, 'warning', 6000);
          return false;
        }
      }
      if (action === 'add_extra_day') {
        const targetDate = String(payload?.date || '').trim();
        const targetPhone = normalizePhone(payload?.repPhone || activeUser.phone);
        const dupInQueue = queueRef.current.some(
          (q) =>
            q.action === 'add_extra_day' &&
            (q.status === 'queued' || q.status === 'saving' || q.status === 'failed') &&
            String(q.payload?.date || '').trim() === targetDate &&
            normalizePhone(q.payload?.repPhone || q.userPhone) === targetPhone
        );
        const dupInState = stateRef.current.extraDays.some(
          (e) =>
            String(e.date || '').trim() === targetDate &&
            normalizePhone(e.ownerPhone) === targetPhone
        );
        if (dupInQueue || dupInState) {
          showToast(
            'تم تسجيل يوم عمل إضافي لهذا المندوب في هذا التاريخ بالفعل.',
            'warning',
            5000
          );
          return false;
        }
      }
      const requestId = newRequestId();
      const item: QueuedMutation = {
        requestId,
        action,
        payload: payloadToQueue,
        userPhone: normalizePhone(activeUser.phone),
        createdAt: new Date().toISOString(),
        status: 'queued',
        error: '',
        hasAttempted: false,
        failCount: 0,
        queuedOffline: !navigator.onLine,
      };
      if (
        ['add_trip', 'add_extra_day', 'add_settlement', 'add_location'].includes(action)
      ) {
        item.localRecordId = `local_${requestId}`;
      }
      queueRef.current = [...queueRef.current, item];
      setMutationQueue((prev) => [...prev, item]);

      if (!navigator.onLine) {
        showToast('تم الحفظ ✓ هيتسجل في الشيت أول ما النت يرجع', 'success', 3000);
      } else {
        void syncMutationQueue().catch(() => {});
      }
      return true;
    },
    [showToast, syncMutationQueue]
  );

  const runMutation = useCallback(
    (action: string, payload: Record<string, any>, successMessage: string) => {
      if (!navigator.onLine) {
        showToast('النت فاصل. افتح النت الأول وبعد كده سجل.', 'error', 6000);
        return Promise.resolve(false);
      }
      const taskId = startSheetTask('write', getRunActionLabel(action));
      return queueServerMutation(async () => {
        try {
          if (inFlightPullRef.current) {
            await inFlightPullRef.current.catch(() => false);
          }
          await apiPost(action, payload, sessionToken());
          updateSheetTaskLabel(taskId, 'جاري تحديث السجلات من Google Sheets...');
          const refreshed = await pullState(false);
          showToast(
            refreshed
              ? successMessage
              : `${successMessage} لكن تعذر تحديث البيانات.`,
            refreshed ? 'success' : 'warning',
            6000
          );
          return true;
        } catch (error: any) {
          await pullState(false);
          showToast(error?.message || 'تعذر تنفيذ العملية.', 'error', 6000);
          return false;
        } finally {
          finishSheetTask(taskId);
        }
      });
    },
    [
      finishSheetTask,
      getRunActionLabel,
      pullState,
      queueServerMutation,
      showToast,
      startSheetTask,
      updateSheetTaskLabel,
    ]
  );

  // Initial sync & network listeners
  useEffect(() => {
    if (sessionToken() && navigator.onLine) {
      pullState(false).then((ok) => {
        if (ok) syncMutationQueue();
      });
      void pushDeviceStateQueue();
    }
    const onOnline = async () => {
      setOnline(true);
      void pushDeviceStateQueue();
      await pullState(true);
      await syncMutationQueue();
    };
    const onOffline = () => {
      setOnline(false);
      showToast(
        'النت فصل — أي تسجيل هيتحفظ على التليفون وهيتبعت أول ما يرجع.',
        'warning',
        3000
      );
    };
    const onVisibilitySync = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        syncMutationQueue();
      }
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisibilitySync);
    const interval = window.setInterval(() => {
      if (navigator.onLine) syncMutationQueue();
    }, 15000);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisibilitySync);
      window.clearInterval(interval);
    };
  }, [pullState, syncMutationQueue, showToast]);

  const currentUserQueue = useMemo(() => {
    const phone = normalizePhone(state.user?.phone);
    return mutationQueue.filter((item) => normalizePhone(item.userPhone) === phone);
  }, [mutationQueue, state.user]);

  const buildQueuedLocalRecords = useCallback(
    (action: string) => {
      return currentUserQueue
        .filter(
          (item) =>
            item.action === action &&
            (item.status === 'queued' || item.status === 'saving' || item.status === 'failed')
        )
        .map((item) => {
          const payload = item.payload || {};
          const repPhone = normalizePhone(payload.repPhone || item.userPhone);
          const acc = state.accounts.find((e) => normalizePhone(e.phone) === repPhone);
          const repName =
            acc?.name ||
            (repPhone === normalizePhone(state.user?.phone) ? state.user?.name || '' : '');
          return {
            id: item.localRecordId || item.requestId,
            queueRequestId: item.requestId,
            ownerPhone: repPhone,
            repPhone,
            repName,
            timestamp: payload.timestamp || item.createdAt,
            date: payload.date || '',
            place: payload.place || '',
            client: payload.client || '',
            clientName: payload.clientName || '',
            mapsUrl: payload.mapsUrl || '',
            lat: payload.lat,
            lng: payload.lng,
            notes: payload.notes || '',
            createdByPhone: repPhone,
            createdByName: repName,
            createdAt: item.createdAt,
            allowance: Number(payload.allowance ?? state.allowance),
            reason: payload.reason || '',
            proofData: payload.proofData || '',
            status: (item.status === 'failed' ? 'sync-failed' : 'sync-pending') as any,
            queueItemStatus: item.status,
            isLocalQueue: true,
          };
        });
    },
    [currentUserQueue, state.accounts, state.allowance, state.user]
  );

  const queuedTrips = useMemo(() => buildQueuedLocalRecords('add_trip') as Trip[], [buildQueuedLocalRecords]);
  const queuedExtraDays = useMemo(
    () => buildQueuedLocalRecords('add_extra_day') as ExtraDay[],
    [buildQueuedLocalRecords]
  );
  const queuedCloseDays = useMemo<CloseDaySheetRecord[]>(() => {
    return currentUserQueue
      .filter(
        (item) =>
          item.action === 'add_close_day' &&
          (item.status === 'queued' || item.status === 'saving' || item.status === 'failed')
      )
      .map((item) => {
        const payload = item.payload || {};
        const repPhone = normalizePhone(payload.repPhone || item.userPhone);
        const acc = state.accounts.find((e) => normalizePhone(e.phone) === repPhone);
        const repName =
          acc?.name ||
          (repPhone === normalizePhone(state.user?.phone) ? state.user?.name || '' : '');
        return {
          id: String(payload.id || item.localRecordId || item.requestId),
          ownerPhone: repPhone,
          repName,
          timestamp: item.createdAt,
          date: String(payload.date || ''),
          client: String(payload.client || ''),
          receivedQty: Number(payload.receivedQty || 0),
          orderQty: Number(payload.orderQty || 0),
          vehicle: String(payload.vehicle || ''),
          createdAt: item.createdAt,
        };
      });
  }, [currentUserQueue, state.accounts, state.user]);
  const queuedLocations = useMemo(
    () => buildQueuedLocalRecords('add_location') as ClientLocation[],
    [buildQueuedLocalRecords]
  );
  const queuedSettlements = useMemo(
    () =>
      currentUserQueue.filter(
        (item) =>
          item.action === 'add_settlement' &&
          (item.status === 'queued' || item.status === 'saving' || item.status === 'failed')
      ),
    [currentUserQueue]
  );

  // Restore cached trip-only suggestions for the active account immediately (works offline)
  useEffect(() => {
    const phone = normalizePhone(state.user?.phone);
    if (!phone) {
      setTripHistoryCache({phone: '', places: [], clients: []});
      tripHistoryLoadedForRef.current = '';
      return;
    }
    try {
      const raw = JSON.parse(localStorage.getItem(TRIP_SUGGESTION_CACHE_KEY) || '{}');
      const entry = raw && typeof raw === 'object' ? raw[phone] : null;
      if (entry && Array.isArray(entry.places) && Array.isArray(entry.clients)) {
        setTripHistoryCache({phone, places: entry.places, clients: entry.clients});
      } else {
        setTripHistoryCache({phone, places: [], clients: []});
      }
    } catch {
      setTripHistoryCache({phone, places: [], clients: []});
    }
  }, [state.user?.phone]);

  // An analysis that could not reach the sheet while the phone was offline is
  // retried here, so the supervisor screen does not quietly miss it.
  useEffect(() => {
    if (!state.user?.phone || !online) return;
    void flushPendingAnalyses(loadAnalyses());
  }, [state.user?.phone, online]);

  // Silently fetch full list_trips once per account/session so trip suggestions contain ALL trips (and ONLY trips)
  useEffect(() => {
    const phone = normalizePhone(state.user?.phone);
    const token = sessionToken();
    if (!phone || !token || !online || !recordsSyncReady) return;
    if (tripHistoryLoadedForRef.current === phone) return;
    tripHistoryLoadedForRef.current = phone;
    let cancelled = false;
    apiPost<{ok: boolean; trips: Trip[]}>(
      'list_trips',
      {from: '2020-01-01', to: '2035-12-31'},
      token
    )
      .then((res) => {
        if (cancelled || !Array.isArray(res?.trips)) return;
        const allPlaces = res.trips.map((t) => resolveCanonicalPlace(t.place)).filter(Boolean);
        const allClients = res.trips.map((t) => (t.client || '').trim()).filter(Boolean);
        setTripHistoryCache({phone, places: allPlaces, clients: allClients});
        try {
          const prevRaw = JSON.parse(localStorage.getItem(TRIP_SUGGESTION_CACHE_KEY) || '{}');
          const nextMap = prevRaw && typeof prevRaw === 'object' ? prevRaw : {};
          nextMap[phone] = {
            places: buildCanonicalPlaceList(allPlaces).slice(0, 300),
            clients: [...new Set(allClients)].slice(0, 300),
          };
          localStorage.setItem(TRIP_SUGGESTION_CACHE_KEY, JSON.stringify(nextMap));
        } catch {
          // Ignore quota errors
        }

        // Prune polluted foreign terms from trip:place and trip:client ONLY using the full authoritative trips list
        const ownTripPlaceNorms = new Set(
          [...allPlaces, ...queuedTrips.map((t) => resolveCanonicalPlace(t.place))]
            .map((p) => normalizeArabicText(p))
            .filter(Boolean)
        );
        const ownTripClientNorms = new Set(
          [...allClients, ...queuedTrips.map((t) => (t.client || '').trim())]
            .map((c) => normalizeArabicText(c))
            .filter(Boolean)
        );
        const foreignPlaceNorms = new Set(
          [...stateRef.current.clientLocations, ...queuedLocations]
            .map((l) => normalizeArabicText(resolveCanonicalPlace(l.place)))
            .filter(Boolean)
        );
        const foreignClientNorms = new Set(
          [
            ...stateRef.current.clientLocations.map((l) => l.clientName),
            ...queuedLocations.map((l) => l.clientName),
            ...stateRef.current.closeDays.map((c) => c.client),
            ...dailyClosings.map((c) => c.clientName || ''),
          ]
            .map((c) => normalizeArabicText(c))
            .filter(Boolean)
        );
        const ownAnalysisClientNorms = new Set(
          [
            ...stateRef.current.clientLocations.map((l) => l.clientName),
            ...queuedLocations.map((l) => l.clientName),
          ]
            .map((c) => normalizeArabicText(c))
            .filter(Boolean)
        );
        const foreignAnalysisNorms = new Set(
          [
            ...allPlaces,
            ...allClients,
            ...stateRef.current.savedPlaces,
            ...stateRef.current.savedClients,
            ...stateRef.current.clientLocations.map((l) => l.place),
            ...queuedLocations.map((l) => l.place),
          ]
            .map((v) => normalizeArabicText(v))
            .filter(Boolean)
        );
        pruneForeignTermsFromBucket('trip:place', foreignPlaceNorms, ownTripPlaceNorms, normalizeArabicText);
        pruneForeignTermsFromBucket('trip:client', foreignClientNorms, ownTripClientNorms, normalizeArabicText);
        pruneForeignTermsFromBucket(
          'analysis:client',
          foreignAnalysisNorms,
          ownAnalysisClientNorms,
          normalizeArabicText
        );
      })
      .catch(() => {
        // Allow retry later if offline/transient error
        if (tripHistoryLoadedForRef.current === phone) {
          tripHistoryLoadedForRef.current = '';
        }
      });
    return () => {
      cancelled = true;
    };
  }, [state.user?.phone, online, recordsSyncReady, queuedTrips, queuedLocations, dailyClosings]);

  // Strictly isolated suggestion lists — zero cross-screen mixing
  const tripOnlyPlaceSuggestions = useMemo(() => {
    const phone = normalizePhone(state.user?.phone);
    const cached = tripHistoryCache.phone === phone ? tripHistoryCache.places : [];
    const base = cached.length > 0 ? cached : state.trips.map((t) => resolveCanonicalPlace(t.place));
    return [...base, ...queuedTrips.map((t) => resolveCanonicalPlace(t.place))].filter(Boolean);
  }, [state.user?.phone, tripHistoryCache, state.trips, queuedTrips]);

  const tripOnlyClientSuggestions = useMemo(() => {
    const phone = normalizePhone(state.user?.phone);
    const cached = tripHistoryCache.phone === phone ? tripHistoryCache.clients : [];
    const base = cached.length > 0 ? cached : state.trips.map((t) => (t.client || '').trim());
    return [...base, ...queuedTrips.map((t) => (t.client || '').trim())].filter(Boolean);
  }, [state.user?.phone, tripHistoryCache, state.trips, queuedTrips]);

  const locationOnlyPlaces = useMemo(
    () =>
      [
        ...state.clientLocations.map((l) => l.place),
        ...queuedLocations.map((l) => l.place),
      ].filter(Boolean),
    [state.clientLocations, queuedLocations]
  );

  const locationOnlyClients = useMemo(
    () =>
      [
        ...state.clientLocations.map((l) => l.clientName),
        ...queuedLocations.map((l) => l.clientName),
      ].filter(Boolean),
    [state.clientLocations, queuedLocations]
  );

  /**
   * Analysis customer suggestions come strictly from registered customer locations
   * (`clientLocations.clientName` + queued registrations) and never from travel
   * records (`trips.place`, `trips.client`, or the legacy mixed `savedClients`).
   */
  const analysisClientSuggestions = useMemo(
    () =>
      buildAnalysisClientSuggestions({
        locationClients: locationOnlyClients,
        savedPlaces: state.savedPlaces,
        locationPlaces: locationOnlyPlaces,
        tripPlaces: tripOnlyPlaceSuggestions,
      }),
    [locationOnlyClients, state.savedPlaces, locationOnlyPlaces, tripOnlyPlaceSuggestions]
  );

  useEffect(() => {
    if (!recordsSyncReady) return;
    const ownNorms = new Set(
      locationOnlyClients.map((c) => normalizeArabicText(c)).filter(Boolean)
    );
    const foreignNorms = new Set(
      [
        ...tripOnlyPlaceSuggestions,
        ...tripOnlyClientSuggestions,
        ...state.trips.map((t) => t.place),
        ...state.trips.map((t) => t.client),
        ...state.savedPlaces,
        ...state.savedClients,
        ...locationOnlyPlaces,
      ]
        .map((v) => normalizeArabicText(v))
        .filter(Boolean)
    );
    pruneForeignTermsFromBucket('analysis:client', foreignNorms, ownNorms, normalizeArabicText);
  }, [
    recordsSyncReady,
    locationOnlyClients,
    locationOnlyPlaces,
    tripOnlyPlaceSuggestions,
    tripOnlyClientSuggestions,
    state.trips,
    state.savedPlaces,
    state.savedClients,
  ]);

  const hasSavedClientLocation = useCallback(
    (clientName: string) => {
      // Same Arabic normalization as the duplicate guard, so a registered client is recognized
      // whatever spelling the rep types (احمد / أحمد, ى / ي, ة / ه).
      const target = normalizeArabicText(clientName);
      if (!target) return false;
      const locs = [...queuedLocations, ...state.clientLocations];
      return locs.some(
        (l) =>
          normalizeArabicText(l.clientName) === target &&
          Boolean(String(l.mapsUrl || '').trim())
      );
    },
    [queuedLocations, state.clientLocations]
  );

  const handleRegisterCurrentClientLocation = useCallback(
    async (clientName: string): Promise<RegisterClientLocationResult> => {
      const name = clientName.trim();
      if (!name) {
        return {ok: false, reason: 'اكتب اسم العميل الأول.'};
      }
      if (!stateRef.current.user) {
        return {ok: false, reason: 'الجلسة انتهت. سجل دخول تاني وجرب.'};
      }
      // Already registered: the gate is satisfied, so there is nothing left to do.
      if (hasSavedClientLocation(name)) return {ok: true};

      // Never waits on the GPS. The entry goes into the offline queue straight away, so the
      // rep's tap always ends at once, and the fix is read at send time: a rep with the GPS
      // off or no network still gets his client recorded, and it leaves once both are back.
      const queued = enqueueMutation('add_location', {
        clientName: name,
        place: '',
        mapsUrl: '',
        lat: '',
        lng: '',
        notes: '',
      });
      if (queued || hasSavedClientLocation(name)) return {ok: true};
      return {ok: false, reason: 'مقدرناش نحفظ موقع العميل. جرب تاني بعد شوية.'};
    },
    [enqueueMutation, hasSavedClientLocation]
  );

  const fetchAllTrips = useCallback(
    async (from: string, to: string): Promise<Trip[]> => {
      const taskId = startSheetTask(
        'fetch',
        'جاري تجميع سجل الرحلات من Google Sheets...'
      );
      try {
        const res = await apiPost<{ok: boolean; trips: Trip[]; error?: string}>(
          'list_trips',
          {from: from || '2020-01-01', to: to || '2035-12-31'},
          sessionToken()
        );
        return (res.trips || []).sort((a, b) =>
          `${b.date}${b.timestamp}`.localeCompare(`${a.date}${a.timestamp}`)
        );
      } finally {
        finishSheetTask(taskId);
      }
    },
    [finishSheetTask, startSheetTask]
  );

  const fetchAllExtraDays = useCallback(
    async (from: string, to: string): Promise<ExtraDay[]> => {
      const taskId = startSheetTask(
        'fetch',
        'جاري تجميع الأيام الإضافية من Google Sheets...'
      );
      try {
        const res = await apiPost<{ok: boolean; extraDays: ExtraDay[]; error?: string}>(
          'list_extra_days',
          {from: from || '2020-01-01', to: to || '2035-12-31'},
          sessionToken()
        );
        return (res.extraDays || []).map((i) => ({...i, status: i.status || 'pending'}));
      } finally {
        finishSheetTask(taskId);
      }
    },
    [finishSheetTask, startSheetTask]
  );

  const handleExportBackup = useCallback(async () => {
    if (!navigator.onLine) {
      showToast('اتصل بالإنترنت لتصدير نسخة احتياطية كاملة من Google Sheets.', 'warning', 5000);
      return;
    }
    const taskId = startSheetTask(
      'fetch',
      'جاري تجهيز وتنزيل النسخة الاحتياطية من Google Sheets...'
    );
    try {
      const token = sessionToken();
      const prep = await apiPost<{ok: boolean; backupToken: string; error?: string}>(
        'prepare_backup',
        {},
        token,
        '',
        {sendTimeoutMs: 45000, maxPollAttempts: 45}
      );
      if (!prep?.ok || !prep.backupToken) {
        throw new Error(prep?.error || 'تعذر تجهيز النسخة الاحتياطية على الخادم.');
      }
      const dl = await apiGet<{ok: boolean; backup?: SheetsBackupPayload; error?: string}>(
        {action: 'download_backup', backupToken: prep.backupToken},
        45000
      );
      if (!dl?.ok || !dl.backup) {
        throw new Error(dl?.error || 'تعذر تنزيل ملف النسخة الاحتياطية.');
      }
      const payload: SheetsBackupPayload = {
        ...dl.backup,
        localData: {
          dailyClosings,
          basculeLedger,
        },
      };
      const filename = downloadBackupJson(payload);
      const d = payload.data;
      showToast(
        `تم تصدير النسخة الاحتياطية (${filename}): ${d.accounts.length} حساب، ${d.trips.length} رحلة، ${d.closeDays.length} تقفيل، ${d.clientLocations.length} موقع.`,
        'success',
        6500
      );
    } catch (err: any) {
      showToast(err?.message || 'تعذر إنشاء النسخة الاحتياطية.', 'error', 6000);
    } finally {
      finishSheetTask(taskId);
    }
  }, [basculeLedger, dailyClosings, finishSheetTask, showToast, startSheetTask]);

  const handlePrepareRestoreBackup = useCallback(
    async (
      file: File
    ): Promise<{backup: AnyBackupPayload; diff: SafeMergeDiff}> => {
      if (!navigator.onLine) {
        throw new Error('اتصل بالإنترنت أولاً لمقارنة النسخة الاحتياطية مع السجلات الحالية.');
      }
      const rawText = await file.text();
      const backup = parseAndValidateBackup(rawText);
      const [allTrips, allExtraDays] = await Promise.all([
        fetchAllTrips('2020-01-01', '2035-12-31'),
        fetchAllExtraDays('2020-01-01', '2035-12-31'),
      ]);
      const diff = computeSafeMergeDiff(backup, {
        accounts: stateRef.current.accounts,
        trips: allTrips,
        extraDays: allExtraDays,
        closeDays: stateRef.current.closeDays,
        settlements: stateRef.current.settlements,
        custodySettlements: stateRef.current.custodySettlements,
        clientLocations: stateRef.current.clientLocations,
        dailyClosings,
        basculeLedger,
        dispatches: stateRef.current.dispatches || [],
      });
      return {backup, diff};
    },
    [basculeLedger, dailyClosings, fetchAllExtraDays, fetchAllTrips]
  );

  const handleExecuteRestoreBackup = useCallback(
    async (
      backup: AnyBackupPayload,
      diff: SafeMergeDiff,
      onProgress: (done: number, total: number, label: string) => void
    ): Promise<{addedCount: number; skippedCount: number; failedCount: number}> => {
      const token = sessionToken();
      let addedCount = 0;
      let skippedCount = 0;
      let failedCount = 0;

      if (backup.format === 'tagaddod-sheets-backup') {
        const localTotal = diff.newDailyClosings.length + diff.newBasculeEntries.length;
        const totalSteps = 1 + localTotal;
        onProgress(0, totalSteps, 'جاري الدمج الآمن على خادم Google Sheets...');

        const serverPayload = {
          format: backup.format,
          schemaVersion: backup.schemaVersion,
          exportedAt: backup.exportedAt,
          data: backup.data,
        };

        const res = await queueServerMutation(() =>
          apiPost<{
            ok: boolean;
            counts?: Record<string, {imported?: number; skipped?: number; updated?: number}>;
            error?: string;
          }>('import_backup', serverPayload, token, '', {
            sendTimeoutMs: 45000,
            maxPollAttempts: 45,
          })
        );

        if (res?.counts) {
          Object.values(res.counts).forEach((c) => {
            addedCount += Number(c?.imported || 0) + Number(c?.updated || 0);
            skippedCount += Number(c?.skipped || 0);
          });
        }
        onProgress(1, totalSteps, 'اكتمل الدمج السحابي على Google Sheets');

        if (diff.newDailyClosings.length > 0) {
          setDailyClosings((prev) => {
            const existingIds = new Set(prev.map((c) => c.id));
            const additions = diff.newDailyClosings.filter((c) => !existingIds.has(c.id));
            return [...additions, ...prev];
          });
          addedCount += diff.newDailyClosings.length;
        }
        skippedCount += diff.skippedCounts.dailyClosings;

        if (diff.newBasculeEntries.length > 0) {
          updateBasculeLedger((prev) => {
            const existingIds = new Set(prev.entries.map((e) => e.id));
            const additions = diff.newBasculeEntries.filter((e) => !existingIds.has(e.id));
            const localLedger = backup.localData?.basculeLedger;
            const nextFixed =
              prev.fixedCustody !== 0
                ? prev.fixedCustody
                : Number(localLedger?.fixedCustody || 0);
            return {
              fixedCustody: nextFixed,
              currentBalance: prev.currentBalance,
              entries: [...additions, ...prev.entries],
            };
          });
          addedCount += diff.newBasculeEntries.length;
        }
        skippedCount += diff.skippedCounts.basculeEntries;

        onProgress(totalSteps, totalSteps, 'اكتمل الدمج الآمن');
      } else {
        skippedCount =
          diff.skippedCounts.accounts +
          diff.skippedCounts.locations +
          diff.skippedCounts.trips +
          diff.skippedCounts.extraDays +
          diff.skippedCounts.settlements +
          diff.skippedCounts.dailyClosings +
          diff.skippedCounts.basculeEntries;

        const total =
          diff.newAccounts.length +
          diff.newLocations.length +
          diff.newTrips.length +
          diff.newExtraDays.length +
          diff.newSettlements.length +
          diff.newDailyClosings.length +
          diff.newBasculeEntries.length;

        let done = 0;
        const step = (label: string) => {
          done += 1;
          onProgress(done, total, label);
        };

        await queueServerMutation(async () => {
          for (const acc of diff.newAccounts) {
            try {
              await apiPost(
                'add_account',
                {name: acc.name, phone: acc.phone, role: acc.role},
                token
              );
              addedCount += 1;
            } catch {
              failedCount += 1;
            }
            step(`إضافة حساب: ${acc.name}`);
          }

          for (const loc of diff.newLocations) {
            try {
              await apiPost(
                'add_location',
                {
                  clientName: loc.clientName,
                  place: loc.place || '',
                  mapsUrl: loc.mapsUrl,
                  lat: loc.lat != null ? String(loc.lat) : '',
                  lng: loc.lng != null ? String(loc.lng) : '',
                  notes: loc.notes || '',
                },
                token
              );
              addedCount += 1;
            } catch {
              failedCount += 1;
            }
            step(`إضافة موقع: ${loc.clientName}`);
          }

          for (const trip of diff.newTrips) {
            try {
              await apiPost(
                'add_trip',
                {
                  date: trip.date,
                  place: trip.place,
                  client: trip.client,
                  allowance: Number(trip.allowance || stateRef.current.allowance),
                  repPhone: normalizePhone(trip.ownerPhone || trip.repPhone),
                  timestamp: trip.timestamp || new Date().toISOString(),
                },
                token
              );
              addedCount += 1;
            } catch {
              failedCount += 1;
            }
            step(`إضافة رحلة: ${trip.date}`);
          }

          for (const ex of diff.newExtraDays) {
            try {
              await apiPost(
                'add_extra_day',
                {
                  date: ex.date,
                  reason: ex.reason,
                  repPhone: normalizePhone(ex.ownerPhone),
                  proofData: '',
                  proofName: '',
                  proofType: '',
                },
                token
              );
              addedCount += 1;
            } catch {
              failedCount += 1;
            }
            step(`إضافة يوم إضافي: ${ex.date}`);
          }

          for (const st of diff.newSettlements) {
            try {
              await apiPost(
                'add_settlement',
                {
                  date: st.date,
                  repPhone: normalizePhone(st.ownerPhone),
                  repName: st.repName,
                  receivedToday: Number(st.receivedToday || 0),
                  priorBalance: Number(st.priorBalance || 0),
                  expenses: Array.isArray(st.expenses) ? st.expenses : [],
                },
                token
              );
              addedCount += 1;
            } catch {
              failedCount += 1;
            }
            step(`إضافة تسوية: ${st.date}`);
          }
        });

        if (diff.newDailyClosings.length > 0) {
          setDailyClosings((prev) => {
            const existingIds = new Set(prev.map((c) => c.id));
            const additions = diff.newDailyClosings.filter((c) => !existingIds.has(c.id));
            return [...additions, ...prev];
          });
          addedCount += diff.newDailyClosings.length;
          done += diff.newDailyClosings.length;
          onProgress(done, total, 'دمج التقفيل اليومي المحلي');
        }

        if (diff.newBasculeEntries.length > 0) {
          updateBasculeLedger((prev) => {
            const existingIds = new Set(prev.entries.map((e) => e.id));
            const additions = diff.newBasculeEntries.filter((e) => !existingIds.has(e.id));
            const nextFixed =
              prev.fixedCustody !== 0 ? prev.fixedCustody : backup.basculeLedger.fixedCustody;
            return {
              fixedCustody: nextFixed,
              currentBalance: prev.currentBalance,
              entries: [...additions, ...prev.entries],
            };
          });
          addedCount += diff.newBasculeEntries.length;
          done += diff.newBasculeEntries.length;
          onProgress(done, total, 'دمج سجلات البسكول والكارتات');
        }
      }

      await pullState(false);
      showToast(
        `اكتمل الدمج الآمن: تم إضافة ${addedCount} سجل جديد وتخطي ${skippedCount} سجل موجود مسبقاً.`,
        failedCount > 0 ? 'warning' : 'success',
        6000
      );
      return {addedCount, skippedCount, failedCount};
    },
    [pullState, queueServerMutation, showToast, updateBasculeLedger]
  );

  const handleOpenTab = async (tab: TabId) => {
    setMoreSheetOpen(false);
    const requiresAuth = [
      'analysisTab',
      'newTripTab',
      'extraDayTab',
      'locationsTab',
      'recordsTab',
      'settlementTab',
      'dispatchTab',
      'repExitDetailsTab',
      'movementReportTab',
      'adminTab',
      'analysesTab',
    ].includes(tab);

    let activeUser = stateRef.current.user;
    if (requiresAuth && !activeUser) {
      const existingToken = sessionToken();
      if (existingToken && navigator.onLine) {
        const restored = inFlightPullRef.current
          ? await inFlightPullRef.current
          : await pullState(false);
        if (restored) {
          activeUser = stateRef.current.user;
        }
      }
      if (!activeUser) {
        if (tab === 'analysisTab') {
          showToast('يجب تسجيل الدخول أولاً لفتح صفحة التحليل.', 'warning');
        }
        setView('auth');
        return;
      }
    }

    const activeIsAdmin = activeUser?.role === 'admin';
    if (
      (tab === 'adminTab' || tab === 'dispatchTab' || tab === 'repExitDetailsTab') &&
      !activeIsAdmin
    ) {
      showToast('هذه الصفحة متاحة للمشرف فقط.', 'error');
      return;
    }
    setView('app');
    setActiveTab(tab);
    if (tab === 'recordsTab') {
      setRecordsSubView('home');
      setCurrentPage(1);
      setExtraCurrentPage(1);
      pullState(false, {tripPage: 1, extraPage: 1});
    } else if (
      [
        'extraDayTab',
        'locationsTab',
        'settlementTab',
        'adminTab',
        'dailyClosingTab',
        'basculeTollsTab',
        'dispatchTab',
        'repExitDetailsTab',
        'movementReportTab',
      ].includes(tab) &&
      activeUser
    ) {
      pullState(false);
    }
  };

  const handleLogin = async ({
    phone,
    password,
    newPassword,
    confirmPassword,
  }: {
    phone: string;
    password: string;
    newPassword: string;
    confirmPassword: string;
  }) => {
    if (loginBusy) return;
    const lockMs = pinLockRemainingMs('login');
    if (lockMs > 0) {
      showToast(
        `تم إيقاف المحاولات مؤقتًا. حاول تاني بعد ${formatPinCountdown(lockMs)}.`,
        'warning',
        5000
      );
      return;
    }
    if (!navigator.onLine) {
      showToast('النت فاصل. افتح النت الأول وبعد كده سجل الدخول.', 'error', 6000);
      return;
    }
    const normPhone = normalizePhone(phone);
    if (normPhone.length < 10) {
      showToast('من فضلك أدخل رقم تليفون صحيح.', 'warning');
      return;
    }
    if (firstLoginMode) {
      const lockedNormalized = normalizePhone(firstLoginPhone);
      if (!lockedNormalized || normPhone !== lockedNormalized) {
        showToast(
          'رقم التليفون مربوط بالحساب ومينفعش يتغير من هنا. ارجع للرئيسية وسجل من جديد.',
          'warning',
          6500
        );
        return;
      }
    }
    if (!firstLoginMode && !password) {
      showToast('اكتب أي رقم سري للمتابعة.', 'warning');
      return;
    }
    if (
      firstLoginMode &&
      (!/^[0-9]{4,}$/.test(newPassword) || newPassword !== confirmPassword)
    ) {
      showToast(
        'الرقم السري يجب أن يتكون من 4 أرقام على الأقل، ويجب أن يتطابق مع التأكيد.',
        'warning',
        6000
      );
      return;
    }

    setLoginBusy(true);
    const loginTaskId = startSheetTask(
      'pull',
      'جاري التحقق من الحساب في Google Sheets...'
    );
    try {
      const res = await apiPost<any>(
        'login',
        {
          phone: normPhone,
          password: firstLoginMode ? '' : password,
          newPassword: firstLoginMode ? newPassword : '',
        },
        ''
      );
      if (!res?.sessionToken) {
        throw new Error('لم يتم استلام رمز الجلسة من الخادم.');
      }
      try {
        localStorage.setItem(APP_CONFIG.sessionKey, res.sessionToken);
      } catch {
        // Free heavy cached state if storage quota was tight, then retry saving session token
        localStorage.removeItem(APP_CONFIG.cacheKey);
        localStorage.setItem(APP_CONFIG.sessionKey, res.sessionToken);
      }
      setFirstLoginMode(false);
      setFirstLoginPhone('');
      clearPinGuard('login');
      updateSheetTaskLabel(loginTaskId, 'جاري تجميع بيانات الحساب من Google Sheets...');
      const loaded = await pullState(false);
      if (!loaded) {
        throw new Error('تم تسجيل الدخول، لكن تعذر تحميل بيانات الحساب.');
      }
      setView('app');
      setActiveTab('homeTab');
      showToast('تم تسجيل الدخول وتحديث البيانات.', 'success');
      await syncMutationQueue();
    } catch (error: any) {
      if (error?.code === 'FIRST_LOGIN') {
        setFirstLoginPhone(normPhone);
        setFirstLoginMode(true);
        showToast(
          'أول دخول للحساب. أنشئ رقمًا سريًا من 4 أرقام على الأقل.',
          'warning',
          6500
        );
      } else if (error?.isBusinessError) {
        const guard = registerPinFailure('login');
        const blockedMs = Math.max(0, guard.lockedUntil - Date.now());
        if (blockedMs > 0) {
          showToast(
            `تم إيقاف المحاولات مؤقتًا بعد محاولات دخول غلط متكررة. حاول تاني بعد ${formatPinCountdown(
              blockedMs
            )}.`,
            'warning',
            8000
          );
        } else {
          showToast(error?.message || 'تعذر تسجيل الدخول.', 'error', 6000);
        }
      } else {
        showToast(error?.message || 'تعذر تسجيل الدخول.', 'error', 6000);
      }
    } finally {
      finishSheetTask(loginTaskId);
      setLoginBusy(false);
    }
  };

  const triggerApkDownload = () => {
    if (!pendingApkRef.current?.url) return;
    const link = document.createElement('a');
    link.href = pendingApkRef.current.url;
    link.download = `TAGADDOD-${pendingApkRef.current.version}.apk`;
    link.rel = 'noopener';
    document.body.append(link);
    link.click();
    link.remove();
  };

  const checkForUpdate = useCallback(
    async (manual = true) => {
      if (!navigator.onLine) {
        if (manual) showToast('اتصل بالإنترنت لفحص آخر إصدار.', 'warning');
        return;
      }
      try {
        const res = await fetch(`${APP_CONFIG.updateCheckUrl}?t=${Date.now()}`, {
          cache: 'no-store',
        });
        if (!res.ok) throw new Error('تعذر الوصول لملف التحديثات.');
        const data = await res.json();

        if (data?.maintenance === true) {
          const maintMsg = String(
            data.maintenanceMessage || 'جاري تحديث النظام، يرجى المحاولة بعد قليل.'
          ).trim();
          if (manual) showToast(maintMsg, 'warning', 7000);
          return;
        }

        let latest = String(data?.version || '').trim();
        let apkUrl = String(data?.apkUrl || '').trim();
        let notes = String(data?.notes || '').trim();

        if (!latest) {
          const fallbackRes = await fetch(`./version.json?t=${Date.now()}`, {
            cache: 'no-store',
          });
          if (fallbackRes.ok) {
            const fallbackData = await fallbackRes.json();
            latest = String(fallbackData?.version || '').trim();
            if (!apkUrl) apkUrl = String(fallbackData?.apkUrl || '').trim();
            if (!notes) notes = String(fallbackData?.notes || '').trim();
          }
        }

        const current = getCurrentAppVersion();
        if (!latest) {
          if (manual) {
            showToast(`أنت على أحدث إصدار بالفعل (v${current}).`, 'success', 5000);
          }
          return;
        }

        const cmp = compareAppVersions(latest, current);
        if (cmp === null) throw new Error('رقم الإصدار غير صالح.');

        if (cmp > 0) {
          pendingApkRef.current = apkUrl ? {url: apkUrl, version: latest} : null;
          setUpdateState({
            version: latest,
            currentVersion: current,
            notes,
            apkUrl,
            stage: 'prompt',
            progress: 0,
          });
        } else if (manual) {
          showToast(`أنت على أحدث إصدار بالفعل (v${current}).`, 'success', 5000);
        }
      } catch (error: any) {
        if (manual) {
          showToast(error?.message || 'تعذر فحص التحديث الآن.', 'error', 6000);
        }
      }
    },
    [showToast]
  );

  const installInAppUpdate = useCallback(async () => {
    if (!updateState) return;
    const targetVersion = updateState.version;
    setUpdateState((prev) => (prev ? {...prev, stage: 'installing', progress: 18} : prev));

    try {
      // 1. مسح الكاش القديم لتحميل النسخة الجديدة بالكامل داخل التطبيق
      if ('caches' in window) {
        const keys = await window.caches.keys();
        await Promise.all(keys.map((k) => window.caches.delete(k)));
      }
      setUpdateState((prev) => (prev ? {...prev, progress: 48} : prev));

      // 2. تحديث عامل الخدمة (Service Worker) إذا كان مسجلاً
      if ('serviceWorker' in navigator) {
        try {
          const reg = await navigator.serviceWorker.getRegistration();
          if (reg) {
            await reg.update();
            if (reg.waiting) {
              reg.waiting.postMessage({type: 'SKIP_WAITING'});
            }
          }
        } catch {
          // Ignore SW update failure
        }
      }
      setUpdateState((prev) => (prev ? {...prev, progress: 76} : prev));

      // 3. سحب أحدث ملفات التطبيق من الخادم مباشرة
      await Promise.allSettled([
        fetch('./index.html', {cache: 'reload'}),
        fetch(`${APP_CONFIG.updateCheckUrl}?t=${Date.now()}`, {cache: 'reload'}),
      ]);

      try {
        localStorage.setItem(APP_CONFIG.appliedVersionKey, targetVersion);
        localStorage.setItem(APP_CONFIG.justUpdatedKey, targetVersion);
      } catch {
        // Ignore storage errors
      }

      setUpdateState((prev) => (prev ? {...prev, progress: 100} : prev));
      await sleep(450);

      // إعادة تحميل فورية داخل التطبيق لتفعيل النسخة الجديدة
      window.location.reload();
    } catch {
      try {
        localStorage.setItem(APP_CONFIG.appliedVersionKey, targetVersion);
      } catch {
        // Ignore
      }
      setUpdateState((prev) => (prev ? {...prev, stage: 'completed', progress: 100} : prev));
    }
  }, [updateState]);

  const autoRefreshingRef = useRef(false);

  const performSilentHardReload = useCallback(async (markerKey: string, markerVal: string) => {
    if (autoRefreshingRef.current) return;
    // تجنب إعادة التحميل إذا كان المندوب يكتب الآن داخل حقل إدخال
    const activeTag = document.activeElement?.tagName;
    if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') {
      return;
    }
    autoRefreshingRef.current = true;
    try {
      sessionStorage.setItem(markerKey, markerVal);
      sessionStorage.setItem('tagaddod_auto_updated_toast', '1');
    } catch {
      // Ignore storage errors
    }
    try {
      if ('caches' in window) {
        const keys = await window.caches.keys();
        await Promise.all(keys.map((k) => window.caches.delete(k)));
      }
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg?.waiting) {
          reg.waiting.postMessage({type: 'SKIP_WAITING'});
        }
      }
    } catch {
      // Ignore cache/SW cleanup failures
    }
    window.location.reload();
  }, []);

  const checkLiveBundleAndAutoRefresh = useCallback(async () => {
    if (!import.meta.env.PROD || !navigator.onLine || autoRefreshingRef.current) return;
    try {
      const currentBuildId =
        typeof __APP_BUILD_ID__ !== 'undefined' ? String(__APP_BUILD_ID__) : '';
      if (currentBuildId) {
        try {
          const metaRes = await fetch(`./build-id.json?t=${Date.now()}`, {cache: 'no-store'});
          if (metaRes.ok) {
            const meta = await metaRes.json();
            const remoteBuildId = String(meta?.buildId || '').trim();
            if (remoteBuildId && remoteBuildId !== currentBuildId) {
              let alreadyRefreshedBuild = '';
              try {
                alreadyRefreshedBuild =
                  sessionStorage.getItem('tagaddod_auto_refreshed_build') || '';
              } catch {
                // Ignore
              }
              if (alreadyRefreshedBuild !== remoteBuildId) {
                await performSilentHardReload('tagaddod_auto_refreshed_build', remoteBuildId);
                return;
              }
            }
          }
        } catch {
          // Fallback to index.html script fingerprint check below
        }
      }

      const res = await fetch(`./index.html?t=${Date.now()}`, {cache: 'no-store'});
      if (!res.ok) return;
      const html = await res.text();
      const matches = Array.from(html.matchAll(/<script[^>]+src=["']([^"']+)["']/gi));
      const remoteAssetScripts = matches
        .map((m) => {
          try {
            return new URL(m[1], window.location.href).pathname;
          } catch {
            return '';
          }
        })
        .filter((p) => p.includes('/assets/'));

      if (remoteAssetScripts.length === 0) return;

      const currentAssetScripts = Array.from(document.scripts)
        .map((s) => {
          if (!s.src) return '';
          try {
            return new URL(s.src, window.location.href).pathname;
          } catch {
            return '';
          }
        })
        .filter((p) => p.includes('/assets/'));

      if (currentAssetScripts.length === 0) return;

      const hasChangedBundle = remoteAssetScripts.some((src) => !currentAssetScripts.includes(src));
      if (!hasChangedBundle) return;

      const nextFingerprint = remoteAssetScripts.join('|');
      let alreadyRefreshedFor = '';
      try {
        alreadyRefreshedFor = sessionStorage.getItem('tagaddod_auto_refreshed_src') || '';
      } catch {
        // Ignore
      }
      if (alreadyRefreshedFor === nextFingerprint) return;

      await performSilentHardReload('tagaddod_auto_refreshed_src', nextFingerprint);
    } catch {
      // Ignore offline/network check errors
    }
  }, [performSilentHardReload]);

  // فحص التحديث التلقائي (كأنه F5) عند فتح التطبيق أو العودة من الخلفية + إظهار رسالة التحديث للمندوب
  useEffect(() => {
    try {
      const currentBuildId =
        typeof __APP_BUILD_ID__ !== 'undefined' ? String(__APP_BUILD_ID__) : '';
      const lastBuildKey = 'tagaddod_last_build_id_v1';
      const prevBuildId = localStorage.getItem(lastBuildKey) || '';
      if (currentBuildId) {
        localStorage.setItem(lastBuildKey, currentBuildId);
      }

      const justUpdated = localStorage.getItem(APP_CONFIG.justUpdatedKey);
      const hasAutoToastFlag = sessionStorage.getItem('tagaddod_auto_updated_toast') === '1';
      if (hasAutoToastFlag) {
        sessionStorage.removeItem('tagaddod_auto_updated_toast');
      }

      if (justUpdated) {
        localStorage.removeItem(APP_CONFIG.justUpdatedKey);
        setUpdateState({
          version: justUpdated,
          stage: 'completed',
          progress: 100,
        });
      } else if (
        hasAutoToastFlag ||
        (currentBuildId && prevBuildId && prevBuildId !== currentBuildId)
      ) {
        showToast('تم تحديث التطبيق بنجاح لأحدث نسخة.', 'success', 4500);
      }
    } catch {
      // Ignore storage errors
    }

    let swControllerHandler: (() => void) | null = null;
    if (import.meta.env.PROD && 'serviceWorker' in navigator) {
      const hadController = Boolean(navigator.serviceWorker.controller);
      swControllerHandler = () => {
        if (!hadController) return;
        let alreadySwReloaded = false;
        try {
          alreadySwReloaded = sessionStorage.getItem('tagaddod_sw_reloaded') === '1';
        } catch {
          // Ignore
        }
        if (!alreadySwReloaded) {
          void performSilentHardReload('tagaddod_sw_reloaded', '1');
        }
      };
      navigator.serviceWorker.addEventListener('controllerchange', swControllerHandler);
      navigator.serviceWorker
        .register('/sw.js', {updateViaCache: 'none'})
        .then((reg) => {
          reg.update().catch(() => {});
          if (reg.waiting) {
            reg.waiting.postMessage({type: 'SKIP_WAITING'});
          }
        })
        .catch(() => {});
    }

    // فحص فوري للنسخة على السيرفر فور فتح التطبيق
    void checkLiveBundleAndAutoRefresh();

    let hiddenSince = 0;
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        hiddenSince = Date.now();
      } else if (document.visibilityState === 'visible') {
        void checkLiveBundleAndAutoRefresh();
        if (hiddenSince && Date.now() - hiddenSince > 60_000) {
          if (navigator.onLine) {
            void checkForUpdate(false);
          }
        }
      }
    };
    const onPageShow = (ev: PageTransitionEvent) => {
      if (ev.persisted) {
        void checkLiveBundleAndAutoRefresh();
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pageshow', onPageShow);

    const timer = window.setTimeout(() => {
      if (navigator.onLine) {
        void checkForUpdate(false);
      }
    }, 1200);

    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pageshow', onPageShow);
      if (swControllerHandler && 'serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('controllerchange', swControllerHandler);
      }
    };
  }, [checkForUpdate, checkLiveBundleAndAutoRefresh, performSilentHardReload, showToast]);

  const unsyncedCount = currentUserQueue.filter(
    (q) => q.status === 'queued' || q.status === 'saving' || q.status === 'failed'
  ).length;

  const hasFailedQueued = currentUserQueue.some((q) => q.status === 'failed');
  const queueBadgeColor = hasFailedQueued ? 'bg-red-600' : 'bg-amber-500';

  const queueKindLabel = (action: string): string => {
    switch (action) {
      case 'add_trip':
        return 'سجل سفر';
      case 'add_extra_day':
        return 'يوم إضافي';
      case 'add_settlement':
        return 'تسوية عهدة';
      case 'add_close_day':
        return 'تقفيل يوم';
      case 'add_dispatch':
        return 'حركة سيارة';
      case 'add_location':
        return 'موقع عميل';
      case 'set_allowance':
        return 'بدل سفر';
      case 'delete_trip':
        return 'حذف رحلة';
      case 'delete_extra_day':
        return 'حذف يوم إضافي';
      case 'delete_location':
        return 'حذف موقع';
      default:
        return 'عملية';
    }
  };

  const queueWhenLabel = (raw?: string): string => {
    const d = raw ? new Date(raw) : new Date();
    if (Number.isNaN(d.getTime())) return '';
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');
    return `${dd}/${mm} - ${hh}:${min}`;
  };

  const queueDetailLines: QueueDetailLine[] = [
    ...currentUserQueue.map((q) => ({
      id: q.requestId,
      source: 'queue' as const,
      title: queueKindLabel(q.action),
      owner: String(q.payload?.repName || state.user?.name || ''),
      when: queueWhenLabel(q.createdAt),
      status: q.status,
      error: q.error,
    })),
    ...(isAdmin
      ? state.extraDays
          .filter((d) => d.status === 'pending')
          .slice(0, 20)
          .map((d) => ({
            id: `extra:${d.id}`,
            source: 'extraReview' as const,
            title: 'يوم إضافي للمراجعة',
            owner: d.repName || d.ownerPhone,
            when: queueWhenLabel(d.timestamp || d.createdAt || d.date),
            status: 'pending' as const,
          }))
      : []),
  ];

  const navItems: {
    id: TabId;
    label: string;
    icon: React.ReactNode;
    adminOnly?: boolean;
    badge?: number;
  }[] = [
    {id: 'homeTab', label: 'القائمة الرئيسية', icon: <TankerTruckIcon className="w-4 h-4" />},
    {id: 'analysisTab', label: 'تحليل العينات', icon: <OilBeakerIcon className="w-4 h-4" />},
    {id: 'dailyClosingTab', label: 'تقفيل اليوم', icon: <DailyClosingIcon className="w-4 h-4" />},
    {id: 'basculeTollsTab', label: 'البسكول والكارتات', icon: <BasculeTollIcon className="w-4 h-4" />},
    {id: 'newTripTab', label: 'تسجيل بدل السفر', icon: <RouteAllowanceIcon className="w-4 h-4" />},
    {id: 'extraDayTab', label: 'يوم عمل إضافي', icon: <ExtraShiftIcon className="w-4 h-4" />},
    {id: 'locationsTab', label: 'مواقع العملاء', icon: <ClientGpsIcon className="w-4 h-4" />},
    {id: 'settlementTab', label: 'تسوية العهدة', icon: <SettlementWalletIcon className="w-4 h-4" />},
    {
      id: 'movementReportTab',
      label: 'إبلاغ التحركات',
      icon: <Truck className="w-4 h-4" />,
    },
    {
      id: 'recordsTab',
      label: 'السجلات',
      icon: <RecordsLedgerIcon className="w-4 h-4" />,
      badge: (isAdmin ? state.pendingExtraCount : 0) + unsyncedCount,
    },
    {
      id: 'dispatchTab',
      label: 'تحرك سيارة',
      icon: <DispatchSendIcon className="w-4 h-4" />,
      adminOnly: true,
    },
    {
      id: 'repExitDetailsTab',
      label: 'تفاصيل خروج المناديب',
      icon: <RecordsLedgerIcon className="w-4 h-4" />,
      adminOnly: true,
    },
    ...(isSupervisor
      ? ([
          {
            id: 'analysesTab' as TabId,
            label: 'تحليلات المناديب',
            icon: <OilBeakerIcon className="w-4 h-4" />,
          },
        ] as {id: TabId; label: string; icon: React.ReactNode}[])
      : []),
    {
      id: 'adminTab',
      label: 'إدارة النظام',
      icon: <FleetAdminIcon className="w-4 h-4" />,
      adminOnly: true,
    },
  ];

  const mobileBottomTabs: {
    id: TabId | 'more';
    label: string;
    icon: React.ReactNode;
    badge?: number;
  }[] = isAdmin
    ? [
        {id: 'homeTab', label: 'الرئيسية', icon: <TankerTruckIcon className="w-5 h-5 shrink-0" />},
        {id: 'analysisTab', label: 'التحليل', icon: <OilBeakerIcon className="w-5 h-5 shrink-0" />},
        {
          id: 'recordsTab',
          label: 'السجلات',
          icon: <RecordsLedgerIcon className="w-5 h-5 shrink-0" />,
          badge: state.pendingExtraCount + unsyncedCount,
        },
        {id: 'dispatchTab', label: 'تحرك', icon: <DispatchSendIcon className="w-5 h-5 shrink-0" />},
        {
          id: 'more',
          label: 'المزيد',
          icon: <LayoutGrid className="w-5 h-5 shrink-0" />,
        },
      ]
    : [
        {id: 'homeTab', label: 'الرئيسية', icon: <TankerTruckIcon className="w-5 h-5 shrink-0" />},
        {id: 'analysisTab', label: 'التحليل', icon: <OilBeakerIcon className="w-5 h-5 shrink-0" />},
        {id: 'dailyClosingTab', label: 'التقفيل', icon: <DailyClosingIcon className="w-5 h-5 shrink-0" />},
        {
          id: 'recordsTab',
          label: 'السجلات',
          icon: <RecordsLedgerIcon className="w-5 h-5 shrink-0" />,
          badge: unsyncedCount,
        },
        {
          id: 'more',
          label: 'المزيد',
          icon: <LayoutGrid className="w-5 h-5 shrink-0" />,
        },
      ];

  const primaryBottomTabIds = mobileBottomTabs
    .filter((t) => t.id !== 'more')
    .map((t) => t.id);

  const moreDrawerItems = navItems.filter(
    (item) =>
      !primaryBottomTabIds.includes(item.id) &&
      (!item.adminOnly || isAdmin)
  );
  const showMobileBottomNav = view !== 'auth';
  const isMoreTabActive =
    moreSheetOpen ||
    (view === 'app' && moreDrawerItems.some((item) => item.id === activeTab));

  const todayStr = getTodayDateString();
  const todayTripsCount =
    state.trips.filter((t) => t.date === todayStr).length +
    queuedTrips.filter((t) => t.date === todayStr).length;
  const todayClosingsCount = dailyClosings.filter((d) => d.date === todayStr).length;
  const queuedPendingCount = currentUserQueue.filter(
    (q) => q.status === 'queued' || q.status === 'saving'
  ).length;
  const queuedFailedCount = currentUserQueue.filter((q) => q.status === 'failed').length;

  const offlinePendingItems = useMemo(
    () =>
      currentUserQueue.filter(
        (q) => q.status === 'queued' || q.status === 'saving' || q.status === 'failed'
      ),
    [currentUserQueue]
  );
  const describedOfflineItems = useMemo(
    () => offlinePendingItems.map(describeQueuedMutation),
    [offlinePendingItems]
  );
  useEffect(() => {
    if (queuedFailedCount === 0) {
      hasShownThreeStrikeAlertRef.current = false;
    }
  }, [queuedFailedCount]);

  const myPhoneNormalized = normalizePhone(state.user?.phone);
  const hasTripToday = Boolean(
    myPhoneNormalized &&
      (state.trips.some(
        (t) =>
          t.date === todayStr &&
          (!t.ownerPhone || normalizePhone(t.ownerPhone) === myPhoneNormalized)
      ) ||
        queuedTrips.some((q) => q.date === todayStr))
  );
  const currentTripReminderKey = state.user && myPhoneNormalized ? `${todayStr}:${myPhoneNormalized}` : '';
  const showTripReminder = Boolean(
    state.user &&
      currentTripReminderKey &&
      !recordsSyncBusy &&
      !hasTripToday &&
      dismissedTripReminderKey !== currentTripReminderKey &&
      !hasSeenTripReminderToday(currentTripReminderKey) &&
      view === 'app' &&
      activeTab !== 'newTripTab'
  );

  const lastRecordedTripInfo = useMemo(() => {
    if (!state.user || !myPhoneNormalized) return null;
    const myTrips = [...queuedTrips, ...state.trips].filter((t) => {
      const ownerMatch = t.ownerPhone && normalizePhone(t.ownerPhone) === myPhoneNormalized;
      const repMatch = t.repPhone && normalizePhone(t.repPhone) === myPhoneNormalized;
      const fallbackMatch = !t.ownerPhone && !t.repPhone;
      return Boolean(ownerMatch || repMatch || fallbackMatch);
    });
    if (myTrips.length === 0) return null;

    const sorted = [...myTrips].sort((a, b) => {
      const dateCmp = String(b.date || '').localeCompare(String(a.date || ''));
      if (dateCmp !== 0) return dateCmp;
      const timeA = new Date(a.createdAt || a.timestamp || 0).getTime() || 0;
      const timeB = new Date(b.createdAt || b.timestamp || 0).getTime() || 0;
      return timeB - timeA;
    });

    const latest = sorted[0];
    if (!latest) return null;

    const cleanDate = String(latest.date || '').trim();
    let dayLabel = cleanDate || 'غير محدد';
    if (cleanDate) {
      const parsed = new Date(`${cleanDate}T12:00:00`);
      if (!Number.isNaN(parsed.getTime())) {
        try {
          const weekday = parsed.toLocaleDateString('ar-EG', {weekday: 'long'});
          dayLabel = `${weekday} ${cleanDate}`;
        } catch {
          dayLabel = cleanDate;
        }
      }
    }

    const client = String(latest.client || '').trim();
    const place = String(latest.place || '').trim();
    const locationLabel =
      client && place && client !== place
        ? `${client} (${place})`
        : client || place || 'غير محدد';

    return {
      dayLabel,
      locationLabel,
    };
  }, [state.user, myPhoneNormalized, queuedTrips, state.trips]);

  const handleSyncQueuedFromAnnouncement = useCallback(() => {
    if (!navigator.onLine) {
      showToast('النت فاصل — افتحه الأول وحاول تاني.', 'warning', 3000);
      return;
    }
    hasShownThreeStrikeAlertRef.current = false;
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(null);
    const hasFailed = queueRef.current.some((q) => q.status === 'failed');
    if (hasFailed) {
      const nextQueue = queueRef.current.map((q) =>
        q.status === 'failed' ? {...q, status: 'queued' as const, failCount: 0, error: ''} : q
      );
      queueRef.current = nextQueue;
      setMutationQueue(nextQueue);
    }
    void syncMutationQueue();
  }, [showToast, syncMutationQueue]);

  useEffect(() => {
    retryAllFailedRef.current = handleSyncQueuedFromAnnouncement;
  }, [handleSyncQueuedFromAnnouncement]);

  const handleRetryQueuedItem = useCallback(
    async (requestId: string) => {
      if (!navigator.onLine) {
        showToast('النت فاصل — افتحه الأول وحاول تاني.', 'warning', 3000);
        return;
      }
      hasShownThreeStrikeAlertRef.current = false;
      const nextQueue = queueRef.current.map((q) =>
        q.requestId === requestId ? {...q, status: 'queued' as const, failCount: 0, error: ''} : q
      );
      queueRef.current = nextQueue;
      setMutationQueue(nextQueue);
      await syncMutationQueue();
    },
    [showToast, syncMutationQueue]
  );

  const handleRemoveQueuedItem = useCallback(
    (requestId: string) => {
      const nextQueue = queueRef.current.filter((q) => q.requestId !== requestId);
      queueRef.current = nextQueue;
      setMutationQueue(nextQueue);
      showToast('تم حذف السجل.', 'info', 3000);
    },
    [showToast]
  );

  const requestRemoveQueuedItem = useCallback(
    (requestId: string) => {
      setConfirmModal({
        title: 'تأكيد حذف العملية',
        message: 'تحب تشيل العملية دي؟ مش هتتسجل في الشيت.',
        confirmLabel: 'نعم، احذف',
        cancelLabel: 'إلغاء',
        tone: 'danger',
        onConfirm: () => {
          setConfirmModal(null);
          handleRemoveQueuedItem(requestId);
        },
      });
    },
    [handleRemoveQueuedItem]
  );

  // Warn once before leaving/closing if there are unsynced records waiting to be sent
  useEffect(() => {
    const hasUnsynced = offlinePendingItems.length > 0;
    if (!hasUnsynced) {
      hasWarnedBeforeUnloadRef.current = false;
      return;
    }
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasWarnedBeforeUnloadRef.current) return;
      hasWarnedBeforeUnloadRef.current = true;
      const msg = 'في سجل لسه ماتبعتش وهيتبعت أول ما النت يرجع.';
      e.preventDefault();
      e.returnValue = msg;
      return msg;
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [offlinePendingItems.length]);

  // What the top bar shows while a sync is in flight: a spinner in place of the
  // last-update text, so the strip never grows a loading sentence.
  const headerSyncing =
    sheetTasks.length > 0 ||
    (online && currentUserQueue.some((q) => q.status === 'queued' && !q.hasAttempted));

  return (
    <AdminPinProvider phone={state.user?.phone || ''} isAdmin={isAdmin}>
    <div className="min-h-screen flex bg-[#F7F3EE] dark:bg-[#090F1B] text-[#1E1A18] dark:text-[#EEF1F6]">
      {/* Executive Dark Fleet Command Sidebar */}
      <aside className="hidden lg:flex w-72 shrink-0 flex-col justify-between border-e border-[#321720] bg-gradient-to-b from-[#230B13] via-[#1B0910] to-[#13070B] text-white sticky top-0 h-screen p-4 overflow-y-auto">
        <div className="space-y-5">
          {/* Brand Header */}
          <div className="flex items-center gap-3 p-2.5 rounded-2xl bg-white/5 border border-white/10">
            <img
              src={BRAND_LOGO_URL}
              alt="TAGADDOD"
              referrerPolicy="no-referrer"
              className="w-13 h-10 rounded-xl object-contain bg-white dark:bg-[#132B2F] p-0.5 border border-amber-400/40 dark:border-[#204349] shrink-0"
            />
            <div className="min-w-0">
              <strong className="block text-base font-extrabold text-white leading-snug">
                مشغلي الحركة
              </strong>
              <span className="block text-xs font-semibold text-amber-300 leading-snug">
                TAGADDOD · رجالة الدلتا
              </span>
            </div>
          </div>

          {/* Connection Status */}
          <div
            data-online-badge={online ? 'true' : undefined}
            className={`px-3 py-2.5 rounded-xl border text-xs font-bold flex items-center gap-2 ${
              online
                ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200 dark:bg-[#0E3F39] dark:border-[#A7EAE3] dark:text-[#A7EAE3]'
                : 'bg-red-500/15 border-red-400/35 text-red-200 dark:bg-[#3E1D24] dark:border-[#7A3340] dark:text-[#EEF1F6]'
            }`}
          >
            {online ? <Wifi className="w-4 h-4 shrink-0" /> : <WifiOff className="w-4 h-4 shrink-0" />}
            <span>{online ? 'متصل' : 'غير متصل'}</span>
          </div>

          {/* Navigation Links */}
          <div className="space-y-2">
            <span className="block px-3 text-xs font-bold text-white/80">
              عمليات المندوب والأسطول
            </span>
            <nav className="space-y-1.5">
              {navItems
                .filter((item) => !item.adminOnly || isAdmin)
                .map((item) => {
                  const active = view === 'app' && activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleOpenTab(item.id)}
                      className={`w-full px-3.5 py-2.5 min-h-[44px] text-sm font-bold rounded-xl flex items-center justify-between gap-2 transition-all ${
                        active
                          ? 'bg-gradient-to-l from-[#6b102e] to-[#8f1840] text-white shadow-md ring-1 ring-amber-400/40'
                          : 'text-white/90 hover:text-white hover:bg-white/10'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2.5 min-w-0">
                        <span className={active ? 'text-amber-300 shrink-0' : 'text-white/85 shrink-0'}>
                          {item.icon}
                        </span>
                        <span className="text-start leading-snug">{item.label}</span>
                      </span>
                      {item.badge && item.badge > 0 ? (
                        <span
                          role="button"
                          tabIndex={0}
                          aria-label="تفاصيل المستني في السجلات"
                          onClick={(event) => {
                            event.stopPropagation();
                            setQueuePanelOpen(true);
                          }}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter' || event.key === ' ') {
                              event.preventDefault();
                              event.stopPropagation();
                              setQueuePanelOpen(true);
                            }
                          }}
                          className={`px-2 py-0.5 text-xs font-extrabold font-mono-tabular ${queueBadgeColor} text-white rounded-md shrink-0`}
                        >
                          {item.badge > 99 ? '99+' : item.badge}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
            </nav>
          </div>
        </div>

        {/* Sidebar Footer: Theme + Update + Account */}
        <div className="space-y-3 pt-4 border-t border-white/15">
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleToggleTheme}
              aria-pressed={themeMode === 'dark'}
              className="px-2.5 py-2.5 min-h-[44px] text-xs font-extrabold border border-amber-400/40 bg-white/10 hover:bg-white/15 text-white rounded-xl flex flex-col items-center justify-center gap-1.5 transition-colors"
            >
              {themeMode === 'dark' ? (
                <Moon className="w-5 h-5 text-amber-300" />
              ) : (
                <Sun className="w-5 h-5 text-amber-300" />
              )}
              <span className="text-xs text-center leading-snug">
                {themeMode === 'dark' ? 'الوضع الليلي' : 'الوضع النهاري'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => checkForUpdate(true)}
              className="px-2.5 py-2.5 min-h-[44px] text-xs font-extrabold border border-white/20 bg-white/10 hover:bg-white/15 text-white rounded-xl flex flex-col items-center justify-center gap-1.5 transition-colors"
            >
              <HeaderUpdateBadgeIcon className="w-6 h-6" />
              <span className="text-xs text-center leading-snug">تحديثات</span>
            </button>
          </div>

          {state.user ? (
            <div className="p-3 rounded-2xl bg-white/8 border border-white/15 space-y-2.5">
              {(() => {
                const sidebarName = getDisplayRepName(state.user.name);
                return (
                  <div className="flex items-center gap-2.5">
                    {state.user.avatar ? (
                      <img
                        src={state.user.avatar}
                        alt={sidebarName || state.user.phone}
                        className="w-10 h-10 rounded-full object-cover border border-amber-400/50 shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-amber-400 text-[#1E1A18] text-xs font-extrabold flex items-center justify-center shrink-0">
                        {(sidebarName || state.user.phone).slice(0, 2)}
                      </div>
                    )}
                    <div className="min-w-0">
                      {sidebarName && (
                        <p className="text-sm font-bold text-white leading-snug break-words">{sidebarName}</p>
                      )}
                      <p className="text-xs text-white/85 font-mono-tabular leading-snug">
                        {state.user.phone} · {isAdmin ? 'مشرف' : 'مندوب'}
                      </p>
                    </div>
                  </div>
                );
              })()}
              <div
                className={`grid gap-2 ${
                  view === 'app' && activeTab === 'homeTab' ? 'grid-cols-2' : 'grid-cols-1'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setView('profile')}
                  className="py-2 min-h-[44px] text-xs font-extrabold border border-white/25 hover:bg-white/15 text-white rounded-xl"
                >
                  حسابي
                </button>
                {view === 'app' && activeTab === 'homeTab' && (
                  <button
                    type="button"
                    onClick={() => {
                      if (navigator.onLine && sessionToken()) {
                        apiPost('logout', {}, sessionToken()).catch(() => {});
                      }
                      localStorage.removeItem(APP_CONFIG.sessionKey);
                      localStorage.removeItem(NAV_STATE_STORAGE_KEY);
                      setState((prev) => ({...prev, user: null, accounts: [], trips: []}));
                      setView('app');
                      setActiveTab('homeTab');
                      setRecordsSubView('home');
                      showToast('تم تسجيل الخروج.', 'success');
                    }}
                    data-logout-btn="true"
                    className="h-[40px] min-h-[40px] text-sm font-medium text-red-100 bg-transparent hover:bg-[#7A3340]/30 border border-[#7A3340] dark:text-[#E0A3A8] rounded-[10px]"
                  >
                    خروج
                  </button>
                )}
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setView('auth')}
              className="w-full py-2.5 min-h-[44px] text-sm font-extrabold text-[#1E1A18] bg-gradient-to-l from-amber-400 to-amber-300 hover:from-amber-300 hover:to-amber-200 rounded-xl inline-flex items-center justify-center gap-2 shadow-sm"
            >
              <LogIn className="w-4 h-4" />
              <span>تسجيل دخول المندوب</span>
            </button>
          )}
        </div>
      </aside>

      {/* Main Content Shell */}
      <div
        className={`flex-1 min-w-0 flex flex-col ${
          !showMobileBottomNav ? 'pb-6 lg:pb-8' : 'pb-28 lg:pb-8'
        }`}
      >
        {/* Top bar: four named keys (home, refresh, theme, profile) sharing the full
            width of the phone, then the connection + last-sync capsule centred
            underneath so the strip reads as one deliberate band. */}
        {!(view === 'app' && activeTab === 'movementReportTab' && state.user) && (
          <TopBar
            online={online}
            syncing={headerSyncing}
            lastUpdate={recordsLastUpdate}
            themeMode={themeMode}
            user={state.user}
            view={view}
            isHome={activeTab === 'homeTab'}
            hidden={headerHidden}
            onHome={() => {
              void handleOpenTab('homeTab');
            }}
            onRefresh={() => checkForUpdate(true)}
            onToggleTheme={handleToggleTheme}
            onProfile={() => setView('profile')}
            onLogin={() => setView('auth')}
          />
        )}

        {/* Main Viewport */}
        <main className="flex-1 px-1.5 py-3 sm:p-6 max-w-6xl w-full mx-auto">
          <FloatingAnnouncementStack
            showTripReminder={showTripReminder}
            todayDate={todayStr}
            lastTripInfo={lastRecordedTripInfo}
            onDismissTripReminder={() => {
              markTripReminderSeenToday(currentTripReminderKey);
              setDismissedTripReminderKey(currentTripReminderKey);
            }}
            onOpenNewTrip={() => {
              markTripReminderSeenToday(currentTripReminderKey);
              setDismissedTripReminderKey(currentTripReminderKey);
              handleOpenTab('newTripTab');
            }}
          />

          {view === 'auth' ? (
            <LoginView
              accounts={state.accounts}
              loginBusy={loginBusy}
              firstLoginMode={firstLoginMode}
              lockedPhone={firstLoginPhone}
              onLogin={handleLogin}
              onCancel={() => {
                setView('app');
                setActiveTab('homeTab');
              }}
              onResetFirstLogin={() => {
                setFirstLoginMode(false);
                setFirstLoginPhone('');
              }}
            />
          ) : view === 'profile' && state.user ? (
            <ProfileView
              user={state.user}
              onSaveProfile={(payload) =>
                runMutation('update_profile', payload, 'تم تحديث بيانات الحساب بنجاح.')
              }
              onClose={() => setView('app')}
              onToast={showToast}
            />
          ) : (
            <>
              {activeTab === 'homeTab' && (
                <HomeLauncherView
                  user={state.user}
                  isAdmin={isAdmin}
                  isSupervisor={isSupervisor}
                  pendingExtraCount={state.pendingExtraCount}
                  todayTripsCount={todayTripsCount}
                  todayClosingsCount={todayClosingsCount}
                  basculeCurrentBalance={basculeLedger.currentBalance}
                  savedLocationsCount={state.clientLocations.length + queuedLocations.length}
                  queuedPendingCount={queuedPendingCount}
                  queuedFailedCount={queuedFailedCount}
                  offlineItems={describedOfflineItems}
                  online={online}
                  onSyncQueueNow={handleSyncQueuedFromAnnouncement}
                  onRetryQueueItem={handleRetryQueuedItem}
                  onRemoveQueueItem={requestRemoveQueuedItem}
                  onOpenTab={handleOpenTab}
                  onOpenLogin={() => setView('auth')}
                  lastUpdate={recordsLastUpdate}
                />
              )}

              {activeTab === 'analysisTab' &&
                (state.user ? (
                  <AnalysisView
                    repName={state.user.name || ''}
                    repPhone={state.user.phone || ''}
                    onBackToClosing={() => setActiveTab('dailyClosingTab')}
                    savedClients={analysisClientSuggestions}
                    hasSavedClientLocation={hasSavedClientLocation}
                    onRegisterClientLocation={handleRegisterCurrentClientLocation}
                    onToast={showToast}
                  />
                ) : (
                  <div className="max-w-md mx-auto my-8 bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] rounded-3xl p-6 text-center space-y-4">
                    <p className="text-sm font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                      يجب تسجيل الدخول أولاً لفتح صفحة التحليل.
                    </p>
                    <button
                      type="button"
                      onClick={() => setView('auth')}
                      className="px-5 py-2.5 text-sm font-extrabold text-white bg-[#6b102e] hover:bg-[#881337] rounded-xl"
                    >
                      تسجيل الدخول
                    </button>
                  </div>
                ))}

              {activeTab === 'dailyClosingTab' && (
                <DailyClosingView
                  user={state.user}
                  isAdmin={isAdmin}
                  accounts={state.accounts}
                  savedClients={[]}
                  records={dailyClosings}
                  sheetCloseDays={state.closeDays}
                  onRequestNewAnalysis={() => setActiveTab('analysisTab')}
                  onSaveRecord={(record) => {
                    setDailyClosings((prev) => [record, ...prev]);
                    if (state.user) {
                      const invoiceImages = (
                        Array.isArray(record.invoicePhotos) && record.invoicePhotos.length > 0
                          ? record.invoicePhotos
                          : record.invoiceDataUrl
                            ? [
                                {
                                  id: 'legacy_invoice',
                                  dataUrl: record.invoiceDataUrl,
                                  name: record.invoiceName || 'invoice.jpg',
                                },
                              ]
                            : []
                      )
                        .filter((p) => Boolean(p?.dataUrl))
                        .slice(0, 10)
                        .map((p) => ({
                          dataUrl: p.dataUrl,
                          name: p.name || 'invoice.jpg',
                          type: 'image/jpeg',
                        }));

                      enqueueMutation('add_close_day', {
                        id: record.id,
                        repPhone: state.user.phone,
                        date: record.date,
                        client: record.clientName || '',
                        receivedQty:
                          Math.round(((Number(record.quantity) || 0) + Number.EPSILON) * 1000) /
                          1000,
                        orderQty:
                          Math.round(
                            ((Number(record.orderedQuantity) || 0) + Number.EPSILON) * 1000
                          ) / 1000,
                        vehicle: record.truckOwner,
                        invoiceImages,
                      });
                    }
                  }}
                  onDeleteRecord={(id) => {
                    setDailyClosings((prev) => prev.filter((r) => r.id !== id));
                    showToast('تم حذف سجل تقفيل اليوم من السجل المحلي.', 'warning');
                  }}
                  onToast={showToast}
                />
              )}

              {activeTab === 'basculeTollsTab' && (
                <BasculeTollsView
                  repName={state.user?.name || ''}
                  savedClients={[]}
                  ledger={basculeLedger}
                  sheetCustodySettlements={state.custodySettlements}
                  onSetFixedCustody={(amount) => {
                    updateBasculeLedger((prev) => ({
                      ...prev,
                      fixedCustody: amount,
                      currentBalance: amount,
                    }));
                    enqueueLedgerFixed(state.user?.phone, amount);
                    if (state.user) {
                      enqueueMutation('add_settlement', {
                        date: getTodayDateString(),
                        repPhone: state.user.phone,
                        repName: state.user.name,
                        receivedToday: amount >= 0 ? amount : 0,
                        priorBalance: amount >= 0 ? 0 : amount,
                        expenses: [],
                        isCustody: true,
                      });
                    }
                  }}
                  onAddEntry={(entry: BasculeTollEntry) => {
                    updateBasculeLedger((prev) => ({
                      ...prev,
                      currentBalance: entry.balanceAfter,
                      entries: [entry, ...prev.entries],
                    }));
                    enqueueLedgerEntry(state.user?.phone, entry);
                    if (state.user) {
                      const expenses = [
                        ...(entry.basculeItems || []).map((b) => ({
                          name: b.clientName,
                          amount: b.amount,
                          gratuity: 0,
                          type: 'pounds' as const,
                          proofImages: (b.proofs || []).slice(0, 10).map((p) => ({
                            dataUrl: p.dataUrl,
                            name: p.name || 'bascule-proof.jpg',
                            type: 'image/jpeg',
                          })),
                        })),
                        ...(entry.tollItems || []).map((t) => ({
                          name: t.label?.trim() || 'كارتات طريق',
                          amount: t.amount,
                          gratuity: 0,
                          type: 'cards' as const,
                          proofImages: (t.proofs || []).slice(0, 10).map((p) => ({
                            dataUrl: p.dataUrl,
                            name: p.name || 'toll-proof.jpg',
                            type: 'image/jpeg',
                          })),
                        })),
                      ];
                      enqueueMutation('add_settlement', {
                        date: entry.date,
                        repPhone: state.user.phone,
                        repName: state.user.name,
                        receivedToday: 0,
                        priorBalance: entry.balanceBefore,
                        expenses,
                        isCustody: true,
                      });
                    }
                  }}
                  onDeleteEntry={(id) => {
                    updateBasculeLedger((prev) => {
                      const target = prev.entries.find((item) => item.id === id);
                      if (!target) return prev;
                      return {
                        ...prev,
                        currentBalance: prev.currentBalance + Number(target.totalDeducted || 0),
                        entries: prev.entries.filter((item) => item.id !== id),
                      };
                    });
                    enqueueLedgerEntryDeleted(state.user?.phone, id);
                    showToast('تم حذف العملية محلياً وإرجاع قيمتها لرصيد العهدة.', 'warning');
                  }}
                  onToast={showToast}
                />
              )}

              {activeTab === 'newTripTab' && state.user && (
                <TripFormView
                  user={state.user}
                  isAdmin={isAdmin}
                  accounts={state.accounts}
                  allowance={state.allowance}
                  savedPlaces={tripOnlyPlaceSuggestions}
                  savedClients={tripOnlyClientSuggestions}
                  clientLocations={[...queuedLocations, ...state.clientLocations]}
                  trips={state.trips}
                  recordsSyncReady={recordsSyncReady}
                  currentUserQueue={currentUserQueue}
                  onEnqueueTrip={(payload) => enqueueMutation('add_trip', payload)}
                  onToast={showToast}
                />
              )}

              {activeTab === 'extraDayTab' && state.user && (
                <ExtraDayFormView
                  user={state.user}
                  isAdmin={isAdmin}
                  accounts={state.accounts}
                  extraDays={state.extraDays}
                  recordsSyncReady={recordsSyncReady}
                  currentUserQueue={currentUserQueue}
                  onFetchAllExtraDays={fetchAllExtraDays}
                  onEnqueueExtraDay={(payload) => enqueueMutation('add_extra_day', payload)}
                  onToast={showToast}
                />
              )}

              {activeTab === 'locationsTab' && state.user && (
                <LocationsView
                  user={state.user}
                  isAdmin={isAdmin}
                  savedPlaces={locationOnlyPlaces}
                  savedClients={locationOnlyClients}
                  clientLocations={state.clientLocations}
                  queuedLocations={queuedLocations}
                  findQueueItem={(action, localId) =>
                    currentUserQueue.find(
                      (q) =>
                        q.action === action &&
                        q.localRecordId === localId &&
                        (q.status === 'queued' || q.status === 'saving' || q.status === 'failed')
                    ) || null
                  }
                  onEnqueueLocation={(payload) => enqueueMutation('add_location', payload)}
                  onDeleteLocation={(id) =>
                    runMutation('delete_location', {id}, 'تم حذف موقع العميل بنجاح.')
                  }
                  onRetryQueue={handleRetryQueuedItem}
                  onRemoveQueue={requestRemoveQueuedItem}
                  onSyncNow={() => pullState(true)}
                  onToast={showToast}
                />
              )}

              {activeTab === 'settlementTab' && state.user && (
                <SettlementView
                  user={state.user}
                  isAdmin={isAdmin}
                  accounts={state.accounts}
                  savedClients={[]}
                  settlements={state.settlements}
                  queuedSettlements={queuedSettlements}
                  onEnqueueSettlement={(payload) => enqueueMutation('add_settlement', payload)}
                  onRetryQueue={handleRetryQueuedItem}
                  onRemoveQueue={requestRemoveQueuedItem}
                  onToast={showToast}
                />
              )}

              {activeTab === 'recordsTab' && state.user && (
                <RecordsView
                  user={state.user}
                  isAdmin={isAdmin}
                  subView={recordsSubView}
                  onChangeSubView={setRecordsSubView}
                  trips={state.trips}
                  tripCount={state.tripCount}
                  tripAllowanceTotal={state.tripAllowanceTotal}
                  queuedTrips={queuedTrips}
                  currentPage={currentPage}
                  onChangeTripPage={async (nextPage) => {
                    setCurrentPage(nextPage);
                    await pullState(true, {tripPage: nextPage});
                  }}
                  extraDays={state.extraDays}
                  extraCount={state.extraCount}
                  pendingExtraCount={state.pendingExtraCount}
                  pendingExtraIds={state.pendingExtraIds}
                  queuedExtraDays={queuedExtraDays}
                  extraCurrentPage={extraCurrentPage}
                  onChangeExtraPage={async (nextPage) => {
                    setExtraCurrentPage(nextPage);
                    await pullState(true, {extraPage: nextPage});
                  }}
                  monthlySummary={state.monthlySummary}
                  summaryMonth={summaryMonth}
                  onChangeSummaryMonth={async (month) => {
                    setSummaryMonth(month);
                    await pullState(false, {summaryMonth: month});
                  }}
                  recordsSyncReady={recordsSyncReady}
                  recordsSyncBusy={recordsSyncBusy}
                  recordsSyncError={recordsSyncError}
                  recordsLastUpdate={recordsLastUpdate}
                  onSyncNow={async () => {
                    const loaded = await pullState(true);
                    if (loaded) await syncMutationQueue();
                    return loaded;
                  }}
                  onDeleteTrip={(id) =>
                    runMutation('delete_trip', {id}, 'تم حذف الرحلة بنجاح.')
                  }
                  onDeleteExtraDay={(id) =>
                    runMutation('delete_extra_day', {id}, 'تم حذف اليوم الإضافي بنجاح.')
                  }
                  onBulkReviewExtra={async (status) => {
                    const sourcePendingIds = state.pendingExtraIds.length
                      ? state.pendingExtraIds
                      : state.extraDays
                          .filter((e) => e.status === 'pending')
                          .map((e) => e.id);
                    const ids = sourcePendingIds.filter(
                      (id) =>
                        !currentUserQueue.some(
                          (q) =>
                            q.action === 'review_records' &&
                            q.payload.type === 'extra' &&
                            q.payload.ids.includes(id)
                        )
                    );
                    if (!ids.length) {
                      showToast(
                        recordsSyncBusy
                          ? 'جاري تجميع الأيام المعلّقة من Google Sheets، انتظر لحظة...'
                          : 'لا توجد سجلات معلّقة جديدة لإرسال القرار.',
                        recordsSyncBusy ? 'info' : 'warning'
                      );
                      return;
                    }
                    const verb = status === 'approved' ? 'قبول' : 'رفض';
                    setConfirmModal({
                      title: `تأكيد ${verb} الأيام الإضافية`,
                      message: `هيتم ${verb} ${ids.length} يوم إضافي معلّق دفعة واحدة. متأكد؟`,
                      confirmLabel: `تأكيد ال${verb}`,
                      tone: status === 'approved' ? 'warning' : 'danger',
                      onConfirm: () => {
                        enqueueMutation('review_records', {type: 'extra', ids, status});
                        setConfirmModal(null);
                      },
                    });
                  }}
                  onSingleReviewExtra={(id, status) => {
                    enqueueMutation('review_records', {
                      type: 'extra',
                      ids: [id],
                      status,
                    });
                  }}
                  onRetryFailedExtraReviews={async () => {
                    const nextQueue = queueRef.current.map((q) =>
                      q.action === 'review_records' &&
                      q.payload.type === 'extra' &&
                      q.status === 'failed'
                        ? {...q, status: 'queued' as const, error: ''}
                        : q
                    );
                    queueRef.current = nextQueue;
                    setMutationQueue(nextQueue);
                    await syncMutationQueue();
                  }}
                  hasFailedExtraReviews={currentUserQueue.some(
                    (q) =>
                      q.action === 'review_records' &&
                      q.payload.type === 'extra' &&
                      q.status === 'failed'
                  )}
                  findQueuedReview={(type, recordId) =>
                    currentUserQueue.find(
                      (q) =>
                        q.action === 'review_records' &&
                        q.payload.type === type &&
                        q.payload.ids.includes(recordId) &&
                        (q.status === 'queued' || q.status === 'saving' || q.status === 'failed')
                    ) || null
                  }
                  findQueuedRecord={(action, localId) =>
                    currentUserQueue.find(
                      (q) =>
                        q.action === action &&
                        q.localRecordId === localId &&
                        (q.status === 'queued' || q.status === 'saving' || q.status === 'failed')
                    ) || null
                  }
                  onRetryQueue={handleRetryQueuedItem}
                  onRemoveQueue={requestRemoveQueuedItem}
                  onExportTripsExcel={async (from, to) => {
                    const taskId = startSheetTask(
                      'fetch',
                      'جاري تجميع وتصدير رحلات Excel من Google Sheets...'
                    );
                    try {
                      const count = await exportTripsExcelReport(from, to, sessionToken());
                      showToast(`تم تصدير ${count} رحلة بنجاح.`, 'success');
                    } catch (error: any) {
                      showToast(error?.message || 'تعذر التصدير.', 'error', 6000);
                    } finally {
                      finishSheetTask(taskId);
                    }
                  }}
                  onExportExtraExcel={async (from, to) => {
                    const taskId = startSheetTask(
                      'fetch',
                      'جاري تجميع وتصدير الأيام الإضافية Excel من Google Sheets...'
                    );
                    try {
                      await exportExtraDaysExcelReport(from, to, sessionToken());
                      showToast('تم تصدير سجل الأيام الإضافية بنجاح.', 'success');
                    } catch (error: any) {
                      showToast(error?.message || 'تعذر التصدير.', 'error', 6000);
                    } finally {
                      finishSheetTask(taskId);
                    }
                  }}
                  onFetchAllTrips={fetchAllTrips}
                  onFetchAllExtraDays={fetchAllExtraDays}
                  closeDays={state.closeDays}
                  queuedCloseDays={queuedCloseDays}
                  onToast={showToast}
                />
              )}

              {activeTab === 'dispatchTab' && state.user && isAdmin && (
                <DispatchView
                  accounts={state.accounts}
                  savedClients={[]}
                  savedPlaces={[]}
                  foreignPlacesToPrune={locationOnlyPlaces}
                  serverDispatches={state.dispatches || []}
                  serverVehicles={state.dispatchVehicles || []}
                  serverDismissedVehicleKeys={state.dismissedDispatchVehicles || []}
                  dispatchVehiclesSupported={Array.isArray(state.dispatchVehicles)}
                  dispatchesSupported={Boolean(state.dispatchesSupported)}
                  onSaveDispatchToSheet={(item) => enqueueMutation('add_dispatch', item)}
                  onDeleteDispatchFromSheet={(id) =>
                    runMutation('delete_dispatch', {id}, 'تم حذف حركة السيارة من Google Sheets.')
                  }
                  onSaveVehicleToSheet={(payload) => {
                    if (Array.isArray(stateRef.current.dispatchVehicles)) {
                      enqueueMutation('save_dispatch_vehicle', payload);
                    }
                  }}
                  onDeleteVehicleFromSheet={(vehicleNumber) => {
                    if (Array.isArray(stateRef.current.dispatchVehicles)) {
                      enqueueMutation('delete_dispatch_vehicle', {vehicleNumber});
                    }
                  }}
                  onToast={showToast}
                />
              )}

              {activeTab === 'repExitDetailsTab' && state.user && isAdmin && (
                <RepExitDetailsView
                  accounts={state.accounts}
                  serverDispatches={state.dispatches || []}
                  serverVehicles={state.dispatchVehicles || []}
                  movementReports={state.movementReports || []}
                  closeDays={state.closeDays || []}
                  dailyClosings={dailyClosings || []}
                  savedClients={state.savedClients || []}
                  savedPlaces={state.savedPlaces || []}
                  autoStartVoice={autoStartVoice}
                  onAutoStartConsumed={() => setAutoStartVoice(false)}
                  onToast={showToast}
                />
              )}

              {activeTab === 'movementReportTab' && state.user && (
                <MovementReportView
                  user={state.user}
                  serverReports={state.movementReports || []}
                  savedPlaces={state.savedPlaces || []}
                  savedClients={state.savedClients || []}
                  clientLocations={state.clientLocations || []}
                  sessionToken={sessionToken}
                  online={online}
                  syncing={headerSyncing}
                  lastUpdate={recordsLastUpdate}
                  themeMode={themeMode}
                  onHome={() => {
                    void handleOpenTab('homeTab');
                  }}
                  onRefresh={() => checkForUpdate(true)}
                  onToggleTheme={handleToggleTheme}
                  onProfile={() => setView('profile')}
                  onUpsertLocalReport={(report: MovementReport) => {
                    setState((prev) => {
                      const list = Array.isArray(prev.movementReports)
                        ? [...prev.movementReports]
                        : [];
                      const idx = list.findIndex((item) => item.id === report.id);
                      if (idx >= 0) list[idx] = {...list[idx], ...report};
                      else list.unshift(report);
                      const next = {...prev, movementReports: list};
                      stateRef.current = next;
                      return next;
                    });
                  }}
                  onToast={showToast}
                />
              )}

              {activeTab === 'analysesTab' && state.user && isSupervisor && (
                <AnalysesSupervisorView
                  accounts={state.accounts}
                  online={online}
                  sessionToken={sessionToken}
                  onToast={showToast}
                />
              )}

              {activeTab === 'adminTab' && state.user && isAdmin && (
                <AdminView
                  user={state.user}
                  accounts={state.accounts}
                  showAppOpens={isSupervisor}
                  allowance={state.allowance}
                  adminKpis={state.adminKpis}
                  monthlySummary={state.monthlySummary}
                  summaryMonth={summaryMonth}
                  trips={state.trips}
                  extraDays={state.extraDays}
                  queuedTrips={queuedTrips}
                  queuedLocations={queuedLocations}
                  clientLocationsCount={state.clientLocations.length}
                  pendingExtraCount={state.pendingExtraCount}
                  syncStatusMessage={syncStatusMessage}
                  onChangeSummaryMonth={async (month) => {
                    setSummaryMonth(month);
                    await pullState(false, {summaryMonth: month});
                  }}
                  onSaveAllowance={(val) =>
                    runMutation(
                      'set_allowance',
                      {allowance: val},
                      'تم حفظ بدل السفر الافتراضي بنجاح.'
                    )
                  }
                  onAddAccount={(payload) =>
                    runMutation('add_account', payload, 'تم إضافة الحساب بنجاح.')
                  }
                  onResetPassword={(phone) =>
                    runMutation('reset_password', {phone}, 'تمت إعادة ضبط كلمة السر.')
                  }
                  onDeleteAccount={(phone) =>
                    runMutation('delete_account', {phone}, 'تم حذف الحساب بنجاح.')
                  }
                  onSyncNow={() => pullState(true)}
                  onOpenPendingExtraReview={() => {
                    setActiveTab('recordsTab');
                    setRecordsSubView('extra');
                    pullState(false);
                  }}
                  onExportBackup={handleExportBackup}
                  onPrepareRestoreBackup={handlePrepareRestoreBackup}
                  onExecuteRestoreBackup={handleExecuteRestoreBackup}
                  onToast={showToast}
                />
              )}
            </>
          )}
        </main>

        <footer className="hidden lg:block text-center text-xs text-[#4F4742] dark:text-[#CBC3BC] py-4">
          TAGADDOD Fleet Operations · Built By Ali Ragab
        </footer>
      </div>

      {/* Mobile "المزيد" Bottom Sheet Drawer */}
      {showMobileBottomNav && moreSheetOpen && (
        <div
          dir="rtl"
          className="lg:hidden fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end"
          onClick={() => setMoreSheetOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="المزيد من الأقسام"
            onClick={(e) => e.stopPropagation()}
            className="w-full bg-white dark:bg-[#161214] border-t-2 border-amber-400/70 rounded-t-3xl overflow-hidden shadow-2xl max-h-[82vh] flex flex-col"
          >
            <div className="flex justify-center py-2 shrink-0">
              <div className="w-12 h-1.5 rounded-full bg-[#C9C0B7] dark:bg-[#4A3F45]" />
            </div>

            {/* Same banner as every screen, so the sheet reads as part of the system. */}
            <div className="relative shrink-0">
              <ScreenBanner spec={SCREEN_BANNERS.more} bare />
              <button
                type="button"
                onClick={() => setMoreSheetOpen(false)}
                className="absolute top-2.5 end-2.5 w-10 h-10 min-w-[40px] min-h-[40px] rounded-xl bg-black/40 hover:bg-black/55 text-white border border-white/30 backdrop-blur-xs flex items-center justify-center shrink-0"
                aria-label="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-5 pt-3.5 pb-safe space-y-4 overflow-y-auto">
            <div className="grid grid-cols-1 gap-2.5 pb-2">
              {moreDrawerItems.map((item) => {
                const isSelected = view === 'app' && activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleOpenTab(item.id)}
                    className={`w-full px-4 py-3 min-h-[54px] rounded-2xl border flex items-center justify-between gap-3 transition-colors ${
                      isSelected
                        ? 'bg-[#FDF2F6] dark:bg-[#2C141E] border-[#6b102e]/60 text-[#6b102e] dark:text-amber-300 font-extrabold'
                        : 'bg-[#FAF8F5] dark:bg-[#1E191B] border-[#E5DDD5] dark:border-[#3A3035] text-[#1E1A18] dark:text-[#F5F2F0] font-bold hover:border-[#6b102e]/40'
                    }`}
                  >
                    <span className="inline-flex items-center gap-3 min-w-0">
                      <span
                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                          isSelected
                            ? 'bg-[#6b102e] text-amber-300'
                            : 'bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#3A3035] text-[#6b102e] dark:text-amber-400'
                        }`}
                      >
                        {item.icon}
                      </span>
                      <span className="text-sm text-start leading-snug">{item.label}</span>
                    </span>
                    <span className="inline-flex items-center gap-2 shrink-0">
                      {item.badge && item.badge > 0 ? (
                        <span className="px-2.5 py-0.5 text-xs font-extrabold font-mono-tabular bg-red-600 text-white rounded-full">
                          {item.badge > 99 ? '99+' : item.badge}
                        </span>
                      ) : null}
                      <ChevronLeft className="w-5 h-5" />
                    </span>
                  </button>
                );
              })}
            </div>
            </div>
          </div>
        </div>
      )}

      {/* Role-aware, High-Contrast Mobile Bottom Navigation Bar (visible on all screens) */}
      {showMobileBottomNav && (
        <nav
          dir="rtl"
          aria-label="التنقل السريع"
          className={
            keyboardOpen
              ? 'hidden'
              : 'lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-gradient-to-t from-[#3B0818] to-[#580C25] text-white border-t-2 border-amber-400/60 shadow-[0_-8px_28px_rgba(35,11,19,0.34)] grid grid-cols-5 gap-1 min-h-[70px] pt-1.5 pb-safe px-1.5'
          }
        >
          {mobileBottomTabs.map((item) => {
            const active =
              item.id === 'more'
                ? isMoreTabActive
                : view === 'app' && activeTab === item.id && !moreSheetOpen;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => {
                  if (item.id === 'more') {
                    setMoreSheetOpen((prev) => !prev);
                  } else {
                    handleOpenTab(item.id);
                  }
                }}
                className={`relative flex flex-col items-center justify-center gap-1 min-h-[54px] px-0.5 py-1.5 rounded-2xl transition-all ${
                  active
                    ? 'bg-white/20 text-amber-300 font-extrabold ring-1 ring-amber-300/60 shadow-inner'
                    : 'text-white/90 hover:text-white hover:bg-white/10 font-bold'
                }`}
              >
                {item.icon}
                <span className="text-xs leading-none whitespace-nowrap">
                  {item.label}
                </span>
                {item.badge && item.badge > 0 ? (
                  <span
                    role="button"
                    tabIndex={0}
                    aria-label="تفاصيل المستني في السجلات"
                    onClick={(event) => {
                      event.stopPropagation();
                      setQueuePanelOpen(true);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        event.stopPropagation();
                        setQueuePanelOpen(true);
                      }
                    }}
                    className={`absolute top-1 end-1.5 px-1.5 min-w-[20px] h-5 text-xs font-extrabold font-mono-tabular ${queueBadgeColor} text-white rounded-full flex items-center justify-center ring-2 ring-[#3B0818]`}
                  >
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>
      )}

      {queuePanelOpen && (
        <QueueDetailsPanel
          lines={queueDetailLines}
          onClose={() => setQueuePanelOpen(false)}
          onRetry={(requestId) => {
            void handleRetryQueuedItem(requestId);
          }}
          onDismiss={(requestId) => {
            requestRemoveQueuedItem(requestId);
          }}
          onReviewExtra={() => {
            setQueuePanelOpen(false);
            setActiveTab('recordsTab');
            setRecordsSubView('extra');
            pullState(false);
          }}
        />
      )}

      <KeyboardSuggestionDock />

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed ${
            !showMobileBottomNav ? 'bottom-6 lg:bottom-6' : 'bottom-[92px] lg:bottom-6'
          } left-1/2 -translate-x-1/2 z-50 px-4 py-3 rounded-xl text-sm font-bold text-white shadow-lg max-w-[92vw] flex items-center justify-center gap-3 text-center leading-snug transition-all ${
            toast.kind === 'success'
              ? 'bg-emerald-700 dark:bg-[#0E3F39] dark:border dark:border-[#A7EAE3] dark:text-[#A7EAE3]'
              : toast.kind === 'warning'
                ? 'bg-amber-700 dark:bg-[#204349] dark:border dark:border-[#A7EAE3] dark:text-[#EEF1F6]'
                : toast.kind === 'error'
                  ? 'bg-red-700 dark:bg-[#3E1D24] dark:border dark:border-[#7A3340] dark:text-[#EEF1F6]'
                  : 'bg-[#1E1A18] dark:bg-[#132B2F] dark:border dark:border-[#204349] dark:text-[#EEF1F6]'
          }`}
        >
          <span>{toast.message}</span>
          {toast.actionLabel && toast.onAction && (
            <button
              type="button"
              onClick={toast.onAction}
              className="px-3 py-1 rounded-lg text-xs font-extrabold whitespace-nowrap shrink-0 bg-white/20 hover:bg-white/30 dark:bg-[#0E766D] dark:hover:bg-[#0C9488] text-white border border-white/30 dark:border-transparent transition-colors"
            >
              {toast.actionLabel}
            </button>
          )}
        </div>
      )}

      <UpdateDownloadModal
        updateState={updateState}
        onStartInstall={installInAppUpdate}
        onDownloadApkFallback={triggerApkDownload}
        onClose={() => setUpdateState(null)}
      />

      <ConfirmModal
        config={confirmModal}
        onClose={() => setConfirmModal(null)}
      />

      <MovementUpdateModal
        open={Boolean(
          view !== 'auth' &&
            state.user &&
            movementUpdateSeenKey !== (normalizePhone(state.user.phone) || state.user.id || '') &&
            !hasSeenMovementUpdate(state.user.phone, state.user.id)
        )}
        onTryNow={() => {
          if (!state.user) return;
          const key = normalizePhone(state.user.phone) || state.user.id || '';
          markMovementUpdateSeen(state.user.phone, state.user.id);
          setMovementUpdateSeenKey(key);
          void handleOpenTab('movementReportTab');
        }}
      />
    </div>
    </AdminPinProvider>
  );
}

export default function App() {
  return (
    <FormAssistProvider>
      <AppContent />
    </FormAssistProvider>
  );
}
