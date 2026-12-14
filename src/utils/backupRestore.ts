import {
  Account,
  BasculeTollEntry,
  BasculeTollLedger,
  ClientLocation,
  CloseDaySheetRecord,
  DailyClosingRecord,
  DispatchHistoryItem,
  ExtraDay,
  Settlement,
  Trip,
} from '../types';
import {getTodayDateString, normalizePhone} from './sheetsApi';

export interface SheetsBackupPayload {
  format: 'tagaddod-sheets-backup';
  schemaVersion: 1;
  exportedAt: string;
  data: {
    accounts: Record<string, any>[];
    trips: Record<string, any>[];
    extraDays: Record<string, any>[];
    closeDays: Record<string, any>[];
    settlements: Record<string, any>[];
    clientLocations: Record<string, any>[];
    settings: Record<string, any>[];
    dispatches?: Record<string, any>[];
  };
  localData?: {
    dailyClosings?: DailyClosingRecord[];
    basculeLedger?: BasculeTollLedger;
    dispatchHistory?: DispatchHistoryItem[];
  };
}

export interface LegacyBackupPayload {
  format: 'tagaddod-fleet-backup-v1';
  exportedAt: string;
  exportedBy: string;
  allowance: number;
  accounts: Account[];
  trips: Trip[];
  extraDays: ExtraDay[];
  settlements: Settlement[];
  clientLocations: ClientLocation[];
  dailyClosings: DailyClosingRecord[];
  basculeLedger: BasculeTollLedger;
}

export type AnyBackupPayload = SheetsBackupPayload | LegacyBackupPayload;

export interface SafeMergeDiff {
  isNativeSheetsBackup: boolean;
  newAccountsCount: number;
  newTripsCount: number;
  newLocationsCount: number;
  newExtraDaysCount: number;
  newCloseDaysCount: number;
  newSettlementsCount: number;
  newDispatchesCount: number;
  newSettingsCount: number;
  newAccounts: Account[];
  newLocations: ClientLocation[];
  newTrips: Trip[];
  newExtraDays: ExtraDay[];
  newSettlements: Settlement[];
  newDailyClosings: DailyClosingRecord[];
  newBasculeEntries: BasculeTollEntry[];
  skippedCounts: {
    accounts: number;
    locations: number;
    trips: number;
    extraDays: number;
    closeDays: number;
    settlements: number;
    dispatches: number;
    settings: number;
    dailyClosings: number;
    basculeEntries: number;
  };
}

export function downloadBackupJson(payload: AnyBackupPayload): string {
  const filename = `TAGADDOD_backup_${getTodayDateString()}.json`;
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], {type: 'application/json;charset=utf-8'});
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}

export function parseAndValidateBackup(rawText: string): AnyBackupPayload {
  let parsed: any;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('ملف النسخة الاحتياطية غير صالح (ليس JSON صحيحاً).');
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('محتوى ملف النسخة الاحتياطية غير صالح.');
  }

  // Primary native Apps Script backup format
  if (parsed.format === 'tagaddod-sheets-backup' && Number(parsed.schemaVersion) === 1) {
    const data = parsed.data;
    const requiredArrays = [
      'accounts',
      'trips',
      'extraDays',
      'closeDays',
      'settlements',
      'clientLocations',
      'settings',
    ];
    if (!data || requiredArrays.some((key) => !Array.isArray(data[key]))) {
      throw new Error('ملف النسخة الاحتياطية ناقص أو تالف.');
    }
    return {
      format: 'tagaddod-sheets-backup',
      schemaVersion: 1,
      exportedAt: String(parsed.exportedAt || new Date().toISOString()),
      data: {
        accounts: data.accounts,
        trips: data.trips,
        extraDays: data.extraDays,
        closeDays: data.closeDays,
        settlements: data.settlements,
        clientLocations: data.clientLocations,
        settings: data.settings,
        ...(Array.isArray(data.dispatches) ? {dispatches: data.dispatches} : {}),
      },
      localData:
        parsed.localData && typeof parsed.localData === 'object' ? parsed.localData : undefined,
    };
  }

  // Legacy client-side backup format fallback
  const root = parsed.data && typeof parsed.data === 'object' ? parsed.data : parsed;
  const hasAnySection =
    Array.isArray(root.accounts) ||
    Array.isArray(root.trips) ||
    Array.isArray(root.extraDays) ||
    Array.isArray(root.settlements) ||
    Array.isArray(root.clientLocations) ||
    Array.isArray(root.dailyClosings) ||
    (root.basculeLedger && Array.isArray(root.basculeLedger.entries));

  if (!hasAnySection) {
    throw new Error('هذا الملف لا يحتوي على بيانات صالحة لنظام TAGADDOD.');
  }

  return {
    format: 'tagaddod-fleet-backup-v1',
    exportedAt: String(parsed.exportedAt || new Date().toISOString()),
    exportedBy: String(parsed.exportedBy || ''),
    allowance: Number.isFinite(Number(root.allowance)) ? Number(root.allowance) : 50,
    accounts: Array.isArray(root.accounts) ? root.accounts : [],
    trips: Array.isArray(root.trips) ? root.trips : [],
    extraDays: Array.isArray(root.extraDays) ? root.extraDays : [],
    settlements: Array.isArray(root.settlements) ? root.settlements : [],
    clientLocations: Array.isArray(root.clientLocations) ? root.clientLocations : [],
    dailyClosings: Array.isArray(root.dailyClosings) ? root.dailyClosings : [],
    basculeLedger:
      root.basculeLedger && typeof root.basculeLedger === 'object'
        ? {
            fixedCustody: Number(root.basculeLedger.fixedCustody || 0),
            currentBalance: Number(root.basculeLedger.currentBalance || 0),
            entries: Array.isArray(root.basculeLedger.entries)
              ? root.basculeLedger.entries
              : [],
          }
        : {fixedCustody: 0, currentBalance: 0, entries: []},
  };
}

function normText(v: unknown): string {
  return String(v || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase('ar-EG');
}

export function computeSafeMergeDiff(
  backup: AnyBackupPayload,
  current: {
    accounts: Account[];
    trips: Trip[];
    extraDays: ExtraDay[];
    closeDays: CloseDaySheetRecord[];
    settlements: Settlement[];
    custodySettlements: Settlement[];
    clientLocations: ClientLocation[];
    dailyClosings: DailyClosingRecord[];
    basculeLedger: BasculeTollLedger;
    dispatches?: DispatchHistoryItem[];
  }
): SafeMergeDiff {
  const isNative = backup.format === 'tagaddod-sheets-backup';
  const rawAccounts = isNative ? backup.data.accounts : backup.accounts;
  const rawLocations = isNative ? backup.data.clientLocations : backup.clientLocations;
  const rawTrips = isNative ? backup.data.trips : backup.trips;
  const rawExtraDays = isNative ? backup.data.extraDays : backup.extraDays;
  const rawCloseDays = isNative ? backup.data.closeDays : [];
  const rawSettlements = isNative ? backup.data.settlements : backup.settlements;
  const rawDispatches = isNative && Array.isArray(backup.data.dispatches) ? backup.data.dispatches : [];
  const rawSettings = isNative ? backup.data.settings : [];
  const rawDailyClosings = isNative
    ? backup.localData?.dailyClosings || []
    : backup.dailyClosings;
  const rawBasculeEntries = isNative
    ? backup.localData?.basculeLedger?.entries || []
    : backup.basculeLedger.entries;

  // 1. Accounts (unique by normalized phone)
  const existingPhones = new Set(
    current.accounts.map((a) => normalizePhone(a.phone)).filter(Boolean)
  );
  const seenBackupPhones = new Set<string>();
  const newAccounts: Account[] = [];
  let skippedAccounts = 0;

  for (const acc of rawAccounts) {
    const phone = normalizePhone(acc.phone);
    const name = String(acc.name || '').trim();
    if (!name || phone.length < 10) continue;
    if (existingPhones.has(phone) || seenBackupPhones.has(phone)) {
      skippedAccounts += 1;
      continue;
    }
    seenBackupPhones.add(phone);
    newAccounts.push({
      id: String(acc.id || ''),
      name,
      phone,
      role: acc.role === 'admin' ? 'admin' : 'rep',
      avatar: String(acc.avatar || ''),
    });
  }

  // 2. Client Locations
  const existingLocIds = new Set(current.clientLocations.map((l) => String(l.id || '')));
  const existingLocKeys = new Set(
    current.clientLocations.map((l) => `${normText(l.clientName)}|${String(l.mapsUrl || '').trim()}`)
  );
  const seenLocKeys = new Set<string>();
  const newLocations: ClientLocation[] = [];
  let skippedLocations = 0;

  for (const loc of rawLocations) {
    const clientName = String(loc.clientName || '').trim();
    const mapsUrl = String(loc.mapsUrl || '').trim();
    if (!clientName || !mapsUrl) continue;
    const key = isNative && loc.id ? String(loc.id) : `${normText(clientName)}|${mapsUrl}`;
    if (
      (loc.id && existingLocIds.has(String(loc.id))) ||
      (!isNative && existingLocKeys.has(key)) ||
      seenLocKeys.has(key)
    ) {
      skippedLocations += 1;
      continue;
    }
    seenLocKeys.add(key);
    newLocations.push(loc as ClientLocation);
  }

  // 3. Trips (unique by id or ownerPhone + date)
  const existingTripIds = new Set(current.trips.map((t) => String(t.id || '')));
  const existingTripKeys = new Set(
    current.trips.map(
      (t) => `${normalizePhone(t.ownerPhone || t.repPhone)}|${String(t.date || '').slice(0, 10)}`
    )
  );
  const seenTripKeys = new Set<string>();
  const newTrips: Trip[] = [];
  let skippedTrips = 0;

  for (const trip of rawTrips) {
    const phone = normalizePhone(trip.ownerPhone || trip.repPhone);
    const date = String(trip.date || '').slice(0, 10);
    if (!date || !trip.place || !trip.client) continue;
    const key = `${phone}|${date}`;
    if (
      (trip.id && existingTripIds.has(String(trip.id))) ||
      existingTripKeys.has(key) ||
      seenTripKeys.has(key)
    ) {
      skippedTrips += 1;
      continue;
    }
    seenTripKeys.add(key);
    newTrips.push(trip as Trip);
  }

  // 4. Extra Days
  const existingExtraIds = new Set(current.extraDays.map((x) => String(x.id || '')));
  const existingExtraKeys = new Set(
    current.extraDays.map(
      (x) =>
        `${normalizePhone(x.ownerPhone)}|${String(x.date || '').slice(0, 10)}|${normText(x.reason)}`
    )
  );
  const seenExtraKeys = new Set<string>();
  const newExtraDays: ExtraDay[] = [];
  let skippedExtraDays = 0;

  for (const ex of rawExtraDays) {
    const phone = normalizePhone(ex.ownerPhone);
    const date = String(ex.date || '').slice(0, 10);
    const reason = String(ex.reason || '').trim();
    if (!date || !reason) continue;
    const key = isNative && ex.id ? String(ex.id) : `${phone}|${date}|${normText(reason)}`;
    if (
      (ex.id && existingExtraIds.has(String(ex.id))) ||
      (!isNative && existingExtraKeys.has(key)) ||
      seenExtraKeys.has(key)
    ) {
      skippedExtraDays += 1;
      continue;
    }
    seenExtraKeys.add(key);
    newExtraDays.push(ex as ExtraDay);
  }

  // 5. CloseDays (from Sheets)
  const existingCloseDayIds = new Set(current.closeDays.map((c) => String(c.id || '')));
  const seenCloseDayIds = new Set<string>();
  let newCloseDaysCount = 0;
  let skippedCloseDays = 0;
  for (const cd of rawCloseDays) {
    const id = String(cd.id || '');
    if (!id) continue;
    if (existingCloseDayIds.has(id) || seenCloseDayIds.has(id)) {
      skippedCloseDays += 1;
      continue;
    }
    seenCloseDayIds.add(id);
    newCloseDaysCount += 1;
  }

  // 6. Settlements (regular + custody)
  const combinedSettlements = [...current.settlements, ...current.custodySettlements];
  const existingSetIds = new Set(combinedSettlements.map((s) => String(s.id || '')));
  const existingSetKeys = new Set(
    combinedSettlements.map(
      (s) =>
        `${normalizePhone(s.ownerPhone)}|${String(s.date || '').slice(0, 10)}|${Number(s.totalCash || 0)}|${Number(s.spent || 0)}`
    )
  );
  const seenSetKeys = new Set<string>();
  const newSettlements: Settlement[] = [];
  let skippedSettlements = 0;

  for (const s of rawSettlements) {
    const phone = normalizePhone(s.ownerPhone);
    const date = String(s.date || '').slice(0, 10);
    if (!date) continue;
    const key =
      isNative && s.id
        ? String(s.id)
        : `${phone}|${date}|${Number(s.totalCash || 0)}|${Number(s.spent || 0)}`;
    if (
      (s.id && existingSetIds.has(String(s.id))) ||
      (!isNative && existingSetKeys.has(key)) ||
      seenSetKeys.has(key)
    ) {
      skippedSettlements += 1;
      continue;
    }
    seenSetKeys.add(key);
    newSettlements.push(s as Settlement);
  }

  // 7. Local Daily Closings
  const existingClosingIds = new Set(current.dailyClosings.map((c) => String(c.id || '')));
  const newDailyClosings: DailyClosingRecord[] = [];
  let skippedClosings = 0;
  for (const c of rawDailyClosings) {
    if (!c.id || existingClosingIds.has(String(c.id))) {
      skippedClosings += 1;
      continue;
    }
    newDailyClosings.push(c);
  }

  // 8. Local Bascule Entries
  const existingBasculeIds = new Set(
    current.basculeLedger.entries.map((b) => String(b.id || ''))
  );
  const newBasculeEntries: BasculeTollEntry[] = [];
  let skippedBascule = 0;
  for (const b of rawBasculeEntries) {
    if (!b.id || existingBasculeIds.has(String(b.id))) {
      skippedBascule += 1;
      continue;
    }
    newBasculeEntries.push(b);
  }

  // 9. Dispatches (from Sheets)
  const existingDispatchIds = new Set(
    (current.dispatches || []).map((item) => String(item.id || ''))
  );
  const seenDispatchIds = new Set<string>();
  let newDispatchesCount = 0;
  let skippedDispatches = 0;
  for (const disp of rawDispatches) {
    const id = String(disp.id || '');
    if (!id) continue;
    if (existingDispatchIds.has(id) || seenDispatchIds.has(id)) {
      skippedDispatches += 1;
      continue;
    }
    seenDispatchIds.add(id);
    newDispatchesCount += 1;
  }

  return {
    isNativeSheetsBackup: isNative,
    newAccountsCount: newAccounts.length,
    newTripsCount: newTrips.length,
    newLocationsCount: newLocations.length,
    newExtraDaysCount: newExtraDays.length,
    newCloseDaysCount,
    newSettlementsCount: newSettlements.length,
    newDispatchesCount,
    newSettingsCount: rawSettings.length,
    newAccounts,
    newLocations,
    newTrips,
    newExtraDays,
    newSettlements,
    newDailyClosings,
    newBasculeEntries,
    skippedCounts: {
      accounts: skippedAccounts,
      locations: skippedLocations,
      trips: skippedTrips,
      extraDays: skippedExtraDays,
      closeDays: skippedCloseDays,
      settlements: skippedSettlements,
      dispatches: skippedDispatches,
      settings: 0,
      dailyClosings: skippedClosings,
      basculeEntries: skippedBascule,
    },
  };
}
