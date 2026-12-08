import {
  Account,
  BasculeTollEntry,
  BasculeTollLedger,
  ClientLocation,
  DailyClosingRecord,
  ExtraDay,
  Settlement,
  Trip,
} from '../types';
import {getTodayDateString, normalizePhone} from './sheetsApi';

export interface FullBackupPayload {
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

export interface SafeMergeDiff {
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
    settlements: number;
    dailyClosings: number;
    basculeEntries: number;
  };
}

export function downloadBackupJson(payload: FullBackupPayload): string {
  const filename = `tagaddod-backup-${getTodayDateString()}.json`;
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

export function parseAndValidateBackup(rawText: string): FullBackupPayload {
  let parsed: any;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('ملف النسخة الاحتياطية غير صالح (ليس JSON صحيحاً).');
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('محتوى ملف النسخة الاحتياطية غير صالح.');
  }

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
  backup: FullBackupPayload,
  current: {
    accounts: Account[];
    trips: Trip[];
    extraDays: ExtraDay[];
    settlements: Settlement[];
    clientLocations: ClientLocation[];
    dailyClosings: DailyClosingRecord[];
    basculeLedger: BasculeTollLedger;
  }
): SafeMergeDiff {
  // 1. Accounts (unique by normalized phone)
  const existingPhones = new Set(
    current.accounts.map((a) => normalizePhone(a.phone)).filter(Boolean)
  );
  const seenBackupPhones = new Set<string>();
  const newAccounts: Account[] = [];
  let skippedAccounts = 0;

  for (const acc of backup.accounts) {
    const phone = normalizePhone(acc.phone);
    const name = String(acc.name || '').trim();
    if (!name || phone.length < 10) continue;
    if (existingPhones.has(phone) || seenBackupPhones.has(phone)) {
      skippedAccounts += 1;
      continue;
    }
    seenBackupPhones.add(phone);
    newAccounts.push({
      ...acc,
      name,
      phone,
      role: acc.role === 'admin' ? 'admin' : 'rep',
    });
  }

  // 2. Client Locations (unique by id or clientName + mapsUrl)
  const existingLocIds = new Set(current.clientLocations.map((l) => String(l.id || '')));
  const existingLocKeys = new Set(
    current.clientLocations.map((l) => `${normText(l.clientName)}|${String(l.mapsUrl || '').trim()}`)
  );
  const seenLocKeys = new Set<string>();
  const newLocations: ClientLocation[] = [];
  let skippedLocations = 0;

  for (const loc of backup.clientLocations) {
    const clientName = String(loc.clientName || '').trim();
    const mapsUrl = String(loc.mapsUrl || '').trim();
    if (!clientName || !mapsUrl) continue;
    const key = `${normText(clientName)}|${mapsUrl}`;
    if (
      (loc.id && existingLocIds.has(String(loc.id))) ||
      existingLocKeys.has(key) ||
      seenLocKeys.has(key)
    ) {
      skippedLocations += 1;
      continue;
    }
    seenLocKeys.add(key);
    newLocations.push(loc);
  }

  // 3. Trips (unique by id or ownerPhone + date)
  const existingTripIds = new Set(current.trips.map((t) => String(t.id || '')));
  const existingTripKeys = new Set(
    current.trips.map((t) => `${normalizePhone(t.ownerPhone || t.repPhone)}|${String(t.date || '').slice(0, 10)}`)
  );
  const seenTripKeys = new Set<string>();
  const newTrips: Trip[] = [];
  let skippedTrips = 0;

  for (const trip of backup.trips) {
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
    newTrips.push(trip);
  }

  // 4. Extra Days (unique by id or ownerPhone + date + reason)
  const existingExtraIds = new Set(current.extraDays.map((x) => String(x.id || '')));
  const existingExtraKeys = new Set(
    current.extraDays.map(
      (x) => `${normalizePhone(x.ownerPhone)}|${String(x.date || '').slice(0, 10)}|${normText(x.reason)}`
    )
  );
  const seenExtraKeys = new Set<string>();
  const newExtraDays: ExtraDay[] = [];
  let skippedExtraDays = 0;

  for (const ex of backup.extraDays) {
    const phone = normalizePhone(ex.ownerPhone);
    const date = String(ex.date || '').slice(0, 10);
    const reason = String(ex.reason || '').trim();
    if (!date || !reason) continue;
    const key = `${phone}|${date}|${normText(reason)}`;
    if (
      (ex.id && existingExtraIds.has(String(ex.id))) ||
      existingExtraKeys.has(key) ||
      seenExtraKeys.has(key)
    ) {
      skippedExtraDays += 1;
      continue;
    }
    seenExtraKeys.add(key);
    newExtraDays.push(ex);
  }

  // 5. Settlements (unique by id or ownerPhone + date + totalCash + spent)
  const existingSetIds = new Set(current.settlements.map((s) => String(s.id || '')));
  const existingSetKeys = new Set(
    current.settlements.map(
      (s) =>
        `${normalizePhone(s.ownerPhone)}|${String(s.date || '').slice(0, 10)}|${Number(s.totalCash || 0)}|${Number(s.spent || 0)}`
    )
  );
  const seenSetKeys = new Set<string>();
  const newSettlements: Settlement[] = [];
  let skippedSettlements = 0;

  for (const s of backup.settlements) {
    const phone = normalizePhone(s.ownerPhone);
    const date = String(s.date || '').slice(0, 10);
    if (!date) continue;
    const key = `${phone}|${date}|${Number(s.totalCash || 0)}|${Number(s.spent || 0)}`;
    if (
      (s.id && existingSetIds.has(String(s.id))) ||
      existingSetKeys.has(key) ||
      seenSetKeys.has(key)
    ) {
      skippedSettlements += 1;
      continue;
    }
    seenSetKeys.add(key);
    newSettlements.push(s);
  }

  // 6. Local Daily Closings (unique by id)
  const existingClosingIds = new Set(current.dailyClosings.map((c) => String(c.id || '')));
  const newDailyClosings: DailyClosingRecord[] = [];
  let skippedClosings = 0;
  for (const c of backup.dailyClosings) {
    if (!c.id || existingClosingIds.has(String(c.id))) {
      skippedClosings += 1;
      continue;
    }
    newDailyClosings.push(c);
  }

  // 7. Local Bascule Entries (unique by id)
  const existingBasculeIds = new Set(
    current.basculeLedger.entries.map((b) => String(b.id || ''))
  );
  const newBasculeEntries: BasculeTollEntry[] = [];
  let skippedBascule = 0;
  for (const b of backup.basculeLedger.entries) {
    if (!b.id || existingBasculeIds.has(String(b.id))) {
      skippedBascule += 1;
      continue;
    }
    newBasculeEntries.push(b);
  }

  return {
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
      settlements: skippedSettlements,
      dailyClosings: skippedClosings,
      basculeEntries: skippedBascule,
    },
  };
}
