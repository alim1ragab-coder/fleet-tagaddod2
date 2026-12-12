import {ExtraDay, Trip} from '../types';
import {apiPost, formatTimestamp, loadXlsxLibrary, reviewLabel} from './sheetsApi';

export async function exportTripsExcelReport(
  from: string,
  to: string,
  sessionToken: string
): Promise<number> {
  if (!from || !to) throw new Error('حدد تاريخ البداية والنهاية قبل التصدير.');
  if (from > to) throw new Error('تاريخ البداية يجب ألا يكون بعد تاريخ النهاية.');

  await loadXlsxLibrary();
  const XLSX = (window as any).XLSX;
  const listResult = await apiPost<{ok: boolean; trips: Trip[]; error?: string}>(
    'list_trips',
    {from, to},
    sessionToken
  );
  if (!listResult?.ok) {
    throw new Error(listResult?.error || 'تعذر تحميل الرحلات للتصدير.');
  }
  const rows = Array.isArray(listResult.trips) ? listResult.trips : [];
  const repNames = [...new Set(rows.map((trip) => trip.repName).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, 'ar')
  );
  const totalAllowance = rows.reduce((sum, trip) => sum + Number(trip.allowance || 0), 0);

  const aoa: any[][] = [
    ['تقرير رحلات مشغلي الحركة - TAGADDOD', '', '', '', '', ''],
    [
      'الطابع الزمني',
      'تاريخ الرحلة',
      'اسم المندوب',
      'المكان / المحافظة',
      'اسم العميل',
      'بدل السفر (ج.م)',
    ],
    ...rows.map((trip) => [
      formatTimestamp(trip.timestamp),
      trip.date || '',
      trip.repName || '',
      trip.place || '',
      trip.client || '',
      Number(trip.allowance || 0),
    ]),
  ];

  const summaryTitleRow = aoa.length + 2;
  aoa.push([], ['ملخص بدل السفر لكل الرحلات', '', '']);
  const summaryHeaderRow = aoa.length + 1;
  aoa.push(['اسم المندوب', 'عدد الرحلات', 'إجمالي بدل السفر (ج.م)']);
  repNames.forEach((name) => {
    const own = rows.filter((trip) => trip.repName === name);
    aoa.push([
      name,
      own.length,
      own.reduce((sum, trip) => sum + Number(trip.allowance || 0), 0),
    ]);
  });
  const grandTotalRow = aoa.length + 1;
  aoa.push(['الإجمالي العام', rows.length, totalAllowance]);

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!views'] = [{RTL: true}];
  ws['!cols'] = [{wch: 24}, {wch: 15}, {wch: 23}, {wch: 23}, {wch: 27}, {wch: 19}];
  ws['!rows'] = aoa.map((_, index) => ({
    hpt:
      index === 0 || index + 1 === summaryTitleRow || index + 1 === summaryHeaderRow
        ? 26
        : 22,
  }));
  ws['!merges'] = [
    {s: {r: 0, c: 0}, e: {r: 0, c: 5}},
    {s: {r: summaryTitleRow - 1, c: 0}, e: {r: summaryTitleRow - 1, c: 2}},
  ];

  const border = {
    top: {style: 'thin', color: {rgb: '9CA3AF'}},
    bottom: {style: 'thin', color: {rgb: '9CA3AF'}},
    left: {style: 'thin', color: {rgb: '9CA3AF'}},
    right: {style: 'thin', color: {rgb: '9CA3AF'}},
  };
  const setStyle = (r: number, c: number, style: any) => {
    const cell = ws[XLSX.utils.encode_cell({r, c})];
    if (cell) {
      cell.s = {
        ...style,
        border,
        alignment: {vertical: 'center', horizontal: 'center', wrapText: true, ...(style.alignment || {})},
      };
    }
  };
  const titleStyle = {
    font: {name: 'Arial', sz: 15, bold: true, color: {rgb: 'FFFFFF'}},
    fill: {fgColor: {rgb: '991B1B'}},
  };
  const headerStyle = {
    font: {name: 'Arial', sz: 11, bold: true, color: {rgb: 'FFFFFF'}},
    fill: {fgColor: {rgb: '1F2937'}},
  };
  const totalStyle = {
    font: {name: 'Arial', sz: 11, bold: true, color: {rgb: '991B1B'}},
    fill: {fgColor: {rgb: 'FEE2E2'}},
  };
  const bodyStyle = {
    font: {name: 'Arial', sz: 10, color: {rgb: '111827'}},
    fill: {fgColor: {rgb: 'FFFFFF'}},
  };

  for (let c = 0; c < 6; c += 1) setStyle(0, c, titleStyle);
  for (let c = 0; c < 6; c += 1) setStyle(1, c, headerStyle);
  for (let r = 2; r < rows.length + 2; r += 1) {
    for (let c = 0; c < 6; c += 1) {
      const style: any = {
        ...bodyStyle,
        fill: {fgColor: {rgb: r % 2 === 0 ? 'F3F4F6' : 'FFFFFF'}},
      };
      if (c === 5) style.numFmt = '#,##0.00';
      setStyle(r, c, style);
    }
  }
  for (let c = 0; c < 3; c += 1) setStyle(summaryTitleRow - 1, c, titleStyle);
  for (let c = 0; c < 3; c += 1) setStyle(summaryHeaderRow - 1, c, headerStyle);
  for (let r = summaryHeaderRow; r < grandTotalRow - 1; r += 1) {
    for (let c = 0; c < 3; c += 1) {
      const style: any = {
        ...bodyStyle,
        fill: {fgColor: {rgb: r % 2 === 0 ? 'F3F4F6' : 'FFFFFF'}},
      };
      if (c === 2) style.numFmt = '#,##0.00';
      setStyle(r, c, style);
    }
  }
  for (let c = 0; c < 3; c += 1) {
    const style: any = {...totalStyle};
    if (c === 2) style.numFmt = '#,##0.00';
    setStyle(grandTotalRow - 1, c, style);
  }
  ws['!autofilter'] = {ref: `A2:F${Math.max(2, rows.length + 2)}`};
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'تقرير الرحلات');
  XLSX.writeFile(wb, `تقرير_رحلات_المناديب_${from}_${to}.xlsx`);
  return rows.length;
}

export async function exportExtraDaysExcelReport(
  from: string,
  to: string,
  sessionToken: string
): Promise<number> {
  if (!from || !to) throw new Error('حدد تاريخ البداية والنهاية.');
  await loadXlsxLibrary();
  const XLSX = (window as any).XLSX;
  const result = await apiPost<{ok: boolean; extraDays: ExtraDay[]; error?: string}>(
    'list_extra_days',
    {from, to},
    sessionToken
  );
  if (!result?.ok) throw new Error(result?.error || 'تعذر تحميل السجلات.');

  const aoa = [
    ['تقرير الأيام الإضافية - TAGADDOD', '', '', '', '', ''],
    ['الطابع الزمني', 'التاريخ', 'المندوب', 'السبب / الملاحظات', 'صورة الإثبات', 'الحالة'],
    ...result.extraDays.map((item) => [
      formatTimestamp(item.timestamp),
      item.date,
      item.repName,
      item.reason,
      item.proofUrl || '',
      reviewLabel(item.status),
    ]),
  ];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!merges'] = [{s: {r: 0, c: 0}, e: {r: 0, c: 5}}];
  ws['!cols'] = [{wch: 24}, {wch: 15}, {wch: 22}, {wch: 35}, {wch: 45}, {wch: 18}];
  ws['!views'] = [{RTL: true}];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'الأيام الإضافية');
  XLSX.writeFile(wb, `الأيام_الإضافية_${from}_${to}.xlsx`);
  return result.extraDays.length;
}
