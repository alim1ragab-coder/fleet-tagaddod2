import {LabSampleResult, SettlementExpense} from '../types';
import {formatMoney} from './sheetsApi';

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function fmtWeightDisplay(v: number): string {
  return Number.isInteger(v) ? String(v) : Number(v).toFixed(2).replace(/\.?0+$/, '');
}

export async function generateAndShareAnalysisImage(
  res: LabSampleResult,
  hasClient: boolean,
  repName: string
): Promise<'shared' | 'downloaded'> {
  const sharedAt = new Date();
  const sharedDate = `${String(sharedAt.getDate()).padStart(2, '0')}-${String(
    sharedAt.getMonth() + 1
  ).padStart(2, '0')}-${sharedAt.getFullYear()}`;
  const hour = sharedAt.getHours();
  const sharedTime = `${hour % 12 || 12}:${String(sharedAt.getMinutes()).padStart(
    2,
    '0'
  )} ${hour >= 12 ? 'م' : 'ص'}`;

  const vehicleText = (res.vehicleType || '').trim();
  const hasVehicle = vehicleText.length > 0;

  const canvas = document.createElement('canvas');
  canvas.width = 1600;
  canvas.height = 1075;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('تعذر إنشاء لوحة الصورة.');

  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.fillStyle = '#e5e7eb';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = '#ffffff';
  drawRoundedRect(ctx, 16, 16, canvas.width - 32, canvas.height - 32, 32);
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#881337';
  ctx.stroke();

  ctx.fillStyle = '#1f2937';
  ctx.font = "800 56px 'Cairo', 'Segoe UI', Tahoma, sans-serif";
  ctx.fillText('تحليل عينة', canvas.width / 2, 68);

  let nextHeaderY = 128;

  if (hasClient) {
    ctx.fillStyle = '#881337';
    ctx.font = "900 50px 'Cairo', 'Segoe UI', Tahoma, sans-serif";
    ctx.fillText(res.clientName, canvas.width / 2, nextHeaderY);
    nextHeaderY += 52;
  }

  if (hasVehicle) {
    ctx.fillStyle = '#374151';
    ctx.font = "800 38px 'Cairo', 'Segoe UI', Tahoma, sans-serif";
    ctx.fillText(`(${vehicleText})`, canvas.width / 2, nextHeaderY);
    nextHeaderY += 48;
  }

  const shareDetailsY = hasClient || hasVehicle ? nextHeaderY + 4 : 160;
  ctx.fillStyle = '#6b7280';
  ctx.font = "600 30px 'Cairo', 'Segoe UI', Tahoma, sans-serif";
  const shareDetails = `${repName ? `المندوب: ${repName}  |  ` : ''}التاريخ: ${sharedDate}  |  الوقت: ${sharedTime}`;
  ctx.fillText(shareDetails, canvas.width / 2, shareDetailsY);

  const dividerY = shareDetailsY + 36;
  ctx.strokeStyle = '#d1d5db';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(140, dividerY);
  ctx.lineTo(canvas.width - 140, dividerY);
  ctx.stroke();

  const wGroupX = 60;
  const wGroupY = dividerY + 26;
  const wGroupW = canvas.width - 120;
  const wGroupH = 235;

  ctx.fillStyle = '#f3f4f6';
  ctx.strokeStyle = '#d1d5db';
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, wGroupX, wGroupY, wGroupW, wGroupH, 24);
  ctx.fill();
  ctx.stroke();

  const weights = [
    {label: 'وزن فارغ', val: fmtWeightDisplay(res.emptyWeight)},
    {label: 'قبل الغليان', val: fmtWeightDisplay(res.beforeBoil)},
    {label: 'بعد الغليان', val: fmtWeightDisplay(res.afterBoil)},
    {label: 'وزن الرواسب', val: fmtWeightDisplay(res.sedimentWeight)},
  ];
  const wGap = 20;
  const wPad = 24;
  const wCardW = (wGroupW - wPad * 2 - wGap * 3) / 4;
  const wCardH = wGroupH - wPad * 2;

  weights.forEach((item, idx) => {
    const cardX = wGroupX + wGroupW - wPad - (idx + 1) * wCardW - idx * wGap;
    const cardY = wGroupY + wPad;

    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#881337';
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, cardX, cardY, wCardW, wCardH, 16);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#4b5563';
    ctx.font = "700 26px 'Cairo', 'Segoe UI', Tahoma, sans-serif";
    ctx.fillText(item.label, cardX + wCardW / 2, cardY + 42);

    ctx.fillStyle = '#1f2937';
    ctx.font = "900 48px 'Cairo', 'Segoe UI', Tahoma, sans-serif";
    ctx.fillText(item.val, cardX + wCardW / 2, cardY + 115);
  });

  const rGroupX = 60;
  const rGroupY = wGroupY + wGroupH + 22;
  const rGroupW = canvas.width - 120;
  const rGroupH = 235;

  ctx.fillStyle = '#f3f4f6';
  ctx.strokeStyle = '#d1d5db';
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, rGroupX, rGroupY, rGroupW, rGroupH, 24);
  ctx.fill();
  ctx.stroke();

  const ratios = [
    {label: 'نسبة المياه', val: `${res.waterPct.toFixed(2)}%`},
    {label: 'نسبة الرواسب', val: `${res.sedimentPct.toFixed(2)}%`},
    {label: 'نسبة الأحماض', val: `${res.acidPct.toFixed(2)}%`},
  ];
  const rGap = 20;
  const rPad = 24;
  const rCardW = (rGroupW - rPad * 2 - rGap * 2) / 3;
  const rCardH = rGroupH - rPad * 2;

  ratios.forEach((item, idx) => {
    const cardX = rGroupX + rGroupW - rPad - (idx + 1) * rCardW - idx * rGap;
    const cardY = rGroupY + rPad;

    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#881337';
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, cardX, cardY, rCardW, rCardH, 16);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#4b5563';
    ctx.font = "700 28px 'Cairo', 'Segoe UI', Tahoma, sans-serif";
    ctx.fillText(item.label, cardX + rCardW / 2, cardY + 45);

    ctx.fillStyle = '#881337';
    ctx.font = "900 54px 'Cairo', 'Segoe UI', Tahoma, sans-serif";
    ctx.fillText(item.val, cardX + rCardW / 2, cardY + 125);
  });

  const dedW = 540;
  const dedH = 148;
  const dedX = (canvas.width - dedW) / 2;
  const dedY = rGroupY + rGroupH + 26;

  ctx.fillStyle = '#881337';
  ctx.strokeStyle = '#4c0519';
  ctx.lineWidth = 3;
  drawRoundedRect(ctx, dedX, dedY, dedW, dedH, 24);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#ffe4e6';
  ctx.font = "700 28px 'Cairo', 'Segoe UI', Tahoma, sans-serif";
  ctx.fillText('الخصم (كجم/طن)', canvas.width / 2, dedY + 44);

  ctx.fillStyle = '#ffffff';
  ctx.font = "900 62px 'Cairo', 'Segoe UI', Tahoma, sans-serif";
  ctx.fillText(String(res.deductionPerTon), canvas.width / 2, dedY + 106);

  const footerY = dedY + dedH + 42;
  ctx.direction = 'ltr';
  ctx.fillStyle = '#6b7280';
  ctx.font = "700 22px 'Plus Jakarta Sans', 'Segoe UI', Tahoma, sans-serif";
  ctx.fillText('Structured by ALI M. RAGAB  •  TAGADDOD', canvas.width / 2, footerY);

  const dataUrl = canvas.toDataURL('image/png');
  try {
    const blob = await (await fetch(dataUrl)).blob();
    const file = new File(
      [blob],
      `تحليل_${res.clientName.replace(/\s+/g, '_')}.png`,
      {type: 'image/png'}
    );
    if (navigator.canShare && navigator.canShare({files: [file]})) {
      await navigator.share({files: [file], title: 'تحليل عينة زيت'});
      return 'shared';
    }
  } catch {
    // Fallback to download
  }

  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = `تحليل_${res.clientName.replace(/\s+/g, '_')}.png`;
  link.click();
  return 'downloaded';
}

export async function generateAndShareSettlementImage(settlement: {
  date: string;
  repName: string;
  receivedToday: number;
  priorBalance: number;
  expenses: SettlementExpense[];
}): Promise<'shared' | 'downloaded' | 'aborted'> {
  const totalCash = settlement.receivedToday + settlement.priorBalance;
  const spent = settlement.expenses.reduce(
    (sum, expense) => sum + expense.amount + expense.gratuity,
    0
  );
  const remaining = totalCash - spent;

  const sheetLines: {label: string; value: string}[] = [];
  settlement.expenses.forEach((expense) => {
    sheetLines.push({label: expense.name, value: formatMoney(expense.amount)});
    if (expense.gratuity > 0) {
      sheetLines.push({
        label: `إكرامية ${expense.name}`,
        value: formatMoney(expense.gratuity),
      });
    }
  });

  const totalRows = Math.max(20, sheetLines.length);
  const width = 900;
  const left = 40;
  const right = width - 40;
  const tableWidth = right - left;
  const numColWidth = 64;
  const amtColWidth = 220;
  const numDivider = right - numColWidth;
  const amtDivider = left + amtColWidth;
  const descMaxWidth = numDivider - amtDivider - 28;

  const topSectionHeight = 160;
  const headerRowHeight = 46;
  const dataRowHeight = 36;
  const summaryRowHeight = 42;
  const summaryGap = 14;
  const summaryCount = 5;
  const height =
    topSectionHeight +
    headerRowHeight +
    totalRows * dataRowHeight +
    summaryGap +
    summaryCount * summaryRowHeight +
    54;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('تعذر تجهيز صورة التسوية.');

  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, width, height);
  context.direction = 'rtl';

  context.textAlign = 'center';
  context.fillStyle = '#e11d21';
  context.font = "900 38px 'Plus Jakarta Sans', 'Segoe UI', Tahoma, sans-serif";
  context.fillText('TAGADDOD', width / 2, 46);

  const dateBoxTop = 62;
  const dateBoxHeight = 44;
  context.strokeStyle = '#111827';
  context.lineWidth = 2.5;
  context.strokeRect(left, dateBoxTop, tableWidth, dateBoxHeight);
  context.textAlign = 'right';
  context.fillStyle = '#111827';
  context.font = "800 22px 'Cairo', 'Segoe UI', Tahoma, sans-serif";
  context.fillText(
    `بيان مصروفات يوم ${settlement.date}`,
    right - 18,
    dateBoxTop + 30,
    tableWidth - 36
  );

  const repBoxTop = dateBoxTop + dateBoxHeight;
  const repBoxHeight = 44;
  context.strokeRect(left, repBoxTop, tableWidth, repBoxHeight);
  context.textAlign = 'center';
  context.font = "800 22px 'Cairo', 'Segoe UI', Tahoma, sans-serif";
  context.fillText(
    `اسم المندوب : ${settlement.repName}`,
    width / 2,
    repBoxTop + 30,
    tableWidth - 36
  );

  let y = repBoxTop + repBoxHeight;

  context.fillStyle = '#d1d5db';
  context.fillRect(left, y, tableWidth, headerRowHeight);
  context.strokeStyle = '#111827';
  context.lineWidth = 2.5;
  context.strokeRect(left, y, tableWidth, headerRowHeight);

  context.lineWidth = 1.8;
  context.beginPath();
  context.moveTo(numDivider, y);
  context.lineTo(numDivider, y + headerRowHeight);
  context.moveTo(amtDivider, y);
  context.lineTo(amtDivider, y + headerRowHeight);
  context.stroke();

  context.fillStyle = '#111827';
  context.font = "800 21px 'Cairo', 'Segoe UI', Tahoma, sans-serif";
  context.textAlign = 'center';
  context.fillText('م', numDivider + numColWidth / 2, y + 30);
  context.fillText('بيان', amtDivider + (descMaxWidth + 28) / 2, y + 30);
  context.fillText('المبلغ', left + amtColWidth / 2, y + 30);

  y += headerRowHeight;

  for (let i = 0; i < totalRows; i += 1) {
    const line = sheetLines[i] || null;
    const isFilled = Boolean(line);

    context.fillStyle = isFilled ? '#b7e4c7' : '#ffffff';
    context.fillRect(left, y, tableWidth, dataRowHeight);

    context.strokeStyle = '#111827';
    context.lineWidth = 1.5;
    context.strokeRect(left, y, tableWidth, dataRowHeight);

    context.beginPath();
    context.moveTo(numDivider, y);
    context.lineTo(numDivider, y + dataRowHeight);
    context.moveTo(amtDivider, y);
    context.lineTo(amtDivider, y + dataRowHeight);
    context.stroke();

    context.fillStyle = '#111827';
    context.font = "700 18px 'Cairo', 'Segoe UI', Tahoma, sans-serif";
    context.textAlign = 'center';
    context.fillText(String(i + 1), numDivider + numColWidth / 2, y + 25);

    if (line) {
      context.textAlign = 'center';
      context.font = "italic 700 19px 'Cairo', 'Segoe UI', Tahoma, sans-serif";
      context.fillText(
        line.label,
        amtDivider + (descMaxWidth + 28) / 2,
        y + 25,
        descMaxWidth
      );

      context.textAlign = 'center';
      context.font = "700 18px 'Cairo', 'Segoe UI', Tahoma, sans-serif";
      context.fillText(line.value, left + amtColWidth / 2, y + 25, amtColWidth - 16);
    }

    y += dataRowHeight;
  }

  y += summaryGap;

  const summaryRows = [
    {label: 'المبلغ المستلم اليوم', value: formatMoney(settlement.receivedToday)},
    {label: 'المبلغ المتبقي من رحلات سابقة', value: formatMoney(settlement.priorBalance)},
    {label: 'إجمالي رصيد العهدة', value: formatMoney(totalCash)},
    {label: 'اجمالي المصروفات', value: formatMoney(spent)},
    {label: 'الرصيد المتبقي', value: formatMoney(remaining)},
  ];

  summaryRows.forEach((row) => {
    context.fillStyle = '#ffffff';
    context.fillRect(left, y, tableWidth, summaryRowHeight);

    context.strokeStyle = '#111827';
    context.lineWidth = 2;
    context.strokeRect(left, y, tableWidth, summaryRowHeight);

    context.beginPath();
    context.moveTo(amtDivider, y);
    context.lineTo(amtDivider, y + summaryRowHeight);
    context.stroke();

    context.fillStyle = '#111827';
    context.font = "800 20px 'Cairo', 'Segoe UI', Tahoma, sans-serif";
    context.textAlign = 'center';
    context.fillText(
      row.label,
      amtDivider + (right - amtDivider) / 2,
      y + 28,
      right - amtDivider - 24
    );
    context.fillText(row.value, left + amtColWidth / 2, y + 28, amtColWidth - 16);

    y += summaryRowHeight;
  });

  context.direction = 'ltr';
  context.textAlign = 'center';
  context.fillStyle = '#6b7280';
  context.font = "700 16px 'Plus Jakarta Sans', 'Segoe UI', Tahoma, sans-serif";
  context.fillText('Structured by ALI M. RAGAB  •  TAGADDOD', width / 2, height - 18);

  const dataUrl = canvas.toDataURL('image/png');
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (result) =>
        result ? resolve(result) : reject(new Error('تعذر إنشاء ملف صورة للتسوية.')),
      'image/png'
    )
  );
  const file = new File([blob], `تسوية_العهدة_${settlement.date}.png`, {
    type: 'image/png',
  });
  if (navigator.canShare && navigator.canShare({files: [file]})) {
    try {
      await navigator.share({files: [file], title: 'تسوية العهدة'});
      return 'shared';
    } catch (error: any) {
      if (error?.name === 'AbortError') return 'aborted';
      throw error;
    }
  }
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = file.name;
  link.click();
  return 'downloaded';
}
