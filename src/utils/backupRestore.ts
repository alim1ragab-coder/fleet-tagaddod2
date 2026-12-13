import {
  Account,
  BasculeTollEntry,
  BasculeTollLedger,
  ClientLocation,
  CloseDaySheetRecord,
  DailyClosingRecord,
  DispatchRecord,
  ExtraDay,
  Settlement,
  Trip,
} from '../types';
import {normalizePhone} from './sheetsApi';

export interface SheetsBackupPayload {
  format: 'tagaddod-sheets-backup';
  schemaVersion: number;
  exportedAt: string;
  data: {
    accounts: Account[];
    trips: Trip[];
    extraDays: ExtraDay[];
    closeDays: CloseDaySheetRecord[];
    settlements: Settlement[];
    custodySettlements: Settlement[];
    clientLocations: ClientLocation[];
    dispatches?: DispatchRecord[];
  };
  localData?: {
    dailyClosings?: DailyClosingRecord[];
    basculeLedger?: BasculeTollLedger;
  };
}

export interface LegacyLocalBackupPayload {
  format?: 'tagaddod-local-backup' | 'legacy-backup';
  exportedAt?: string;
  accounts?: Account[];
  trips?: Trip[];
  extraDays?: ExtraDay[];
  settlements?: Settlement[];
  clientLocations?: ClientLocation[];
  dailyClosings?: DailyClosingRecord[];
  basculeLedger: BasculeTollLedger;
}

export type AnyBackupPayload = SheetsBackupPayload | LegacyLocalBackupPayload;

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

export function downloadBackupJson(payload: SheetsBackupPayload): string {
  const datePart = new Date().toISOString().slice(0, 10);
  const filename = `tagaddod_backup_${datePart}.json`;
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  return filename;
}

export function parseAndValidateBackup(rawText: string): AnyBackupPayload {
  let parsed: any;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('ملف النسخة الاحتياطية غير صالح (ليس بصيغة JSON صحيحة).');
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('هيكل ملف النسخة الاحتياطية غير صحيح.');
  }

  if (parsed.format === 'tagaddod-sheets-backup' && parsed.data) {
    const d = parsed.data;
    return {
      format: 'tagaddod-sheets-backup',
      schemaVersion: Number(parsed.schemaVersion || 1),
      exportedAt: String(parsed.exportedAt || new Date().toISOString()),
      data: {
        accounts: Array.isArray(d.accounts) ? d.accounts : [],
        trips: Array.isArray(d.trips) ? d.trips : [],
        extraDays: Array.isArray(d.extraDays) ? d.extraDays : [],
        closeDays: Array.isArray(d.closeDays) ? d.closeDays : [],
        settlements: Array.isArray(d.settlements) ? d.settlements : [],
        custodySettlements: Array.isArray(d.custodySettlements) ? d.custodySettlements : [],
        clientLocations: Array.isArray(d.clientLocations) ? d.clientLocations : [],
        dispatches: Array.isArray(d.dispatches) ? d.dispatches : [],
      },
      localData: parsed.localData || {},
    };
  }

  if (
    Array.isArray(parsed.trips) ||
    Array.isArray(parsed.accounts) ||
    Array.isArray(parsed.dailyClosings)
  ) {
    return {
      format:
        parsed.format === 'tagaddod-local-backup'
          ? 'tagaddod-local-backup'
          : 'legacy-backup',
      exportedAt: String(parsed.exportedAt || ''),
      accounts: Array.isArray(parsed.accounts) ? parsed.accounts : [],
      trips: Array.isArray(parsed.trips) ? parsed.trips : [],
      extraDays: Array.isArray(parsed.extraDays) ? parsed.extraDays : [],
      settlements: Array.isArray(parsed.settlements) ? parsed.settlements : [],
      clientLocations: Array.isArray(parsed.clientLocations) ? parsed.clientLocations : [],
      dailyClosings: Array.isArray(parsed.dailyClosings) ? parsed.dailyClosings : [],
      basculeLedger:
        parsed.basculeLedger && typeof parsed.basculeLedger === 'object'
          ? {
              fixedCustody: Number(parsed.basculeLedger.fixedCustody || 0),
              currentBalance: Number(parsed.basculeLedger.currentBalance || 0),
              entries: Array.isArray(parsed.basculeLedger.entries)
                ? parsed.basculeLedger.entries
                : [],
            }
          : {fixedCustody: 0, currentBalance: 0, entries: []},
    };
  }

  throw new Error('تنسيق ملف النسخة الاحتياطية غير مدعوم.');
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
    dispatches: DispatchRecord[];
  }
): SafeMergeDiff {
  const bAccounts: Account[] =
    backup.format === 'tagaddod-sheets-backup'
      ? backup.data.accounts
      : backup.accounts || [];
  const bLocations: ClientLocation[] =
    backup.format === 'tagaddod-sheets-backup'
      ? backup.data.clientLocations
      : backup.clientLocations || [];
  const bTrips: Trip[] =
    backup.format === 'tagaddod-sheets-backup' ? backup.data.trips : backup.trips || [];
  const bExtra: ExtraDay[] =
    backup.format === 'tagaddod-sheets-backup'
      ? backup.data.extraDays
      : backup.extraDays || [];
  const bSettlements: Settlement[] =
    backup.format === 'tagaddod-sheets-backup'
      ? backup.data.settlements
      : backup.settlements || [];
  const bClosings: DailyClosingRecord[] =
    backup.format === 'tagaddod-sheets-backup'
      ? backup.localData?.dailyClosings || []
      : backup.dailyClosings || [];
  const bBascule: BasculeTollEntry[] =
    backup.format === 'tagaddod-sheets-backup'
      ? backup.localData?.basculeLedger?.entries || []
      : backup.basculeLedger?.entries || [];

  const curAccountPhones = new Set(current.accounts.map((a) => normalizePhone(a.phone)));
  const newAccounts = bAccounts.filter((a) => {
    const p = normalizePhone(a.phone);
    return p && !curAccountPhones.has(p);
  });

  const normText = (v?: string) =>
    String(v || '')
      .trim()
      .replace(/\s+/g, ' ')
      .toLocaleLowerCase('ar-EG');

  const curLocKeys = new Set(
    current.clientLocations.map((l) => `${normText(l.clientName)}|${l.mapsUrl}`)
  );
  const newLocations = bLocations.filter(
    (l) => !curLocKeys.has(`${normText(l.clientName)}|${l.mapsUrl}`)
  );

  const curTripKeys = new Set(
    current.trips.map(
      (t) =>
        `${t.date}|${normalizePhone(t.ownerPhone || t.repPhone)}|${normText(
          t.client
        )}|${normText(t.place)}`
    )
  );
  const newTrips = bTrips.filter(
    (t) =>
      !curTripKeys.has(
        `${t.date}|${normalizePhone(t.ownerPhone || t.repPhone)}|${normText(
          t.client
        )}|${normText(t.place)}`
      )
  );

  const curExtraKeys = new Set(
    current.extraDays.map((e) => `${e.date}|${normalizePhone(e.ownerPhone || e.repPhone)}`)
  );
  const newExtraDays = bExtra.filter(
    (e) => !curExtraKeys.has(`${e.date}|${normalizePhone(e.ownerPhone || e.repPhone)}`)
  );

  const curSettlementIds = new Set(current.settlements.map((s) => s.id));
  const newSettlements = bSettlements.filter((s) => s.id && !curSettlementIds.has(s.id));

  const curClosingIds = new Set(current.dailyClosings.map((c) => c.id));
  const newDailyClosings = bClosings.filter((c) => c.id && !curClosingIds.has(c.id));

  const curBasculeIds = new Set(current.basculeLedger.entries.map((e) => e.id));
  const newBasculeEntries = bBascule.filter((e) => e.id && !curBasculeIds.has(e.id));

  return {
    newAccounts,
    newLocations,
    newTrips,
    newExtraDays,
    newSettlements,
    newDailyClosings,
    newBasculeEntries,
    skippedCounts: {
      accounts: bAccounts.length - newAccounts.length,
      locations: bLocations.length - newLocations.length,
      trips: bTrips.length - newTrips.length,
      extraDays: bExtra.length - newExtraDays.length,
      settlements: bSettlements.length - newSettlements.length,
      dailyClosings: bClosings.length - newDailyClosings.length,
      basculeEntries: bBascule.length - newBasculeEntries.length,
    },
  };
}
