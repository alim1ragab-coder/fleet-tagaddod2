import {ExtraDay, Trip} from '../types';
import {apiPost} from './sheetsApi';

function escapeHtml(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function downloadExcelTable(
  filename: string,
  title: string,
  headers: string[],
  rows: (string | number)[][]
) {
  const thCells = headers
    .map(
      (h) =>
        `<th style="background:#6b102e;color:#ffffff;font-weight:bold;padding:8px;border:1px solid #d1d5db;">${escapeHtml(
          h
        )}</th>`
    )
    .join('');

  const bodyRows = rows
    .map(
      (r) =>
        `<tr>${r
          .map(
            (cell) =>
              `<td style="padding:7px;border:1px solid #d1d5db;text-align:center;">${escapeHtml(
                cell
              )}</td>`
          )
          .join('')}</tr>`
    )
    .join('');

  const html = `
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" dir="rtl">
<head><meta charset="UTF-8" /><title>${escapeHtml(title)}</title></head>
<body>
  <table border="1" style="border-collapse:collapse;font-family:Cairo,Arial,sans-serif;">
    <thead><tr>${thCells}</tr></thead>
    <tbody>${bodyRows}</tbody>
  </table>
</body>
</html>`.trim();

  const blob = new Blob([`\uFEFF${html}`], {
    type: 'application/vnd.ms-excel;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function exportTripsExcelReport(
  from: string,
  to: string,
  token: string
): Promise<number> {
  const res = await apiPost<{ok: boolean; trips: Trip[]; error?: string}>(
    'list_trips',
    {from: from || '2020-01-01', to: to || '2035-12-31'},
    token
  );
  const trips = Array.isArray(res?.trips) ? res.trips : [];
  if (trips.length === 0) {
    throw new Error('لا توجد رحلات في النطاق الزمني المحدد.');
  }

  const sorted = [...trips].sort((a, b) =>
    `${b.date}${b.timestamp || ''}`.localeCompare(`${a.date}${a.timestamp || ''}`)
  );

  const rows = sorted.map((t, idx) => [
    idx + 1,
    t.date || '',
    t.repName || t.repPhone || t.ownerPhone || '',
    t.client || '',
    t.place || '',
    Number(t.allowance || 0),
  ]);

  downloadExcelTable(
    `tagaddod_trips_${from || 'all'}_${to || 'all'}.xls`,
    'سجل رحلات بدل السفر',
    ['#', 'التاريخ', 'المندوب', 'العميل', 'البلد / المكان', 'بدل السفر (ج)'],
    rows
  );
  return rows.length;
}

export async function exportExtraDaysExcelReport(
  from: string,
  to: string,
  token: string
): Promise<number> {
  const res = await apiPost<{ok: boolean; extraDays: ExtraDay[]; error?: string}>(
    'list_extra_days',
    {from: from || '2020-01-01', to: to || '2035-12-31'},
    token
  );
  const items = Array.isArray(res?.extraDays) ? res.extraDays : [];
  if (items.length === 0) {
    throw new Error('لا توجد أيام إضافية في النطاق الزمني المحدد.');
  }

  const statusLabel = (s: string) =>
    s === 'approved' ? 'مقبول' : s === 'rejected' ? 'مرفوض' : 'قيد المراجعة';

  const rows = items.map((e, idx) => [
    idx + 1,
    e.date || '',
    e.repName || e.repPhone || e.ownerPhone || '',
    e.reason || '',
    statusLabel(e.status),
    e.reviewedBy || '',
  ]);

  downloadExcelTable(
    `tagaddod_extra_days_${from || 'all'}_${to || 'all'}.xls`,
    'سجل الأيام الإضافية',
    ['#', 'التاريخ', 'المندوب', 'السبب', 'الحالة', 'تمت المراجعة بواسطة'],
    rows
  );
  return rows.length;
}
