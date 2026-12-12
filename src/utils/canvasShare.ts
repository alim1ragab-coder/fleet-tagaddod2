import {LabSampleResult, Settlement} from '../types';

function drawRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

async function shareOrDownloadCanvas(
  canvas: HTMLCanvasElement,
  filename: string,
  shareTitle: string
): Promise<'shared' | 'downloaded'> {
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('تعذر توليد ملف الصورة.'))),
      'image/png'
    );
  });

  const file = new File([blob], filename, {type: 'image/png'});
  if (
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({files: [file]})
  ) {
    try {
      await navigator.share({
        title: shareTitle,
        files: [file],
      });
      return 'shared';
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        throw new Error('تم إلغاء المشاركة.');
      }
      // Fallback to file download if native share sheet fails
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  return 'downloaded';
}

export async function generateAndShareAnalysisImage(
  res: LabSampleResult,
  showClient: boolean,
  repName: string
): Promise<'shared' | 'downloaded'> {
  if (document.fonts?.ready) {
    await document.fonts.ready.catch(() => {});
  }

  const width = 920;
  const height = 1040;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('تعذر تهيئة لوحة الرسم.');

  ctx.direction = 'rtl';

  // Background
  ctx.fillStyle = '#ECEAEF';
  ctx.fillRect(0, 0, width, height);

  // Outer Card
  ctx.fillStyle = '#FFFFFF';
  drawRoundRect(ctx, 36, 36, width - 72, height - 72, 34);
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#7D0F2E';
  ctx.stroke();

  // Header Band
  ctx.fillStyle = '#7D0F2E';
  drawRoundRect(ctx, 36, 36, width - 72, 165, 34);
  ctx.fill();
  ctx.fillRect(36, 150, width - 72, 51);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#FCD34D';
  ctx.font = '800 22px Cairo, sans-serif';
  ctx.fillText('TAGADDOD · فحص جودة الزيت المستعمل', width / 2, 92);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 38px Cairo, sans-serif';
  ctx.fillText('تقرير تحليل عينة', width / 2, 146);

  const nowStr = new Date().toLocaleString('ar-EG', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  ctx.fillStyle = '#FDE68A';
  ctx.font = '600 18px Cairo, sans-serif';
  ctx.fillText(nowStr, width / 2, 184);

  // Metadata Box
  ctx.fillStyle = '#F8F6F9';
  drawRoundRect(ctx, 72, 232, width - 144, showClient ? 200 : 145, 22);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#E2D9DE';
  ctx.stroke();

  let metaY = 285;
  ctx.textAlign = 'right';
  const drawMetaRow = (label: string, val: string) => {
    ctx.fillStyle = '#6B625C';
    ctx.font = '700 22px Cairo, sans-serif';
    ctx.fillText(label, width - 102, metaY);
    ctx.fillStyle = '#1E1A18';
    ctx.font = '800 24px Cairo, sans-serif';
    ctx.fillText(val, width - 290, metaY);
    metaY += 52;
  };

  if (showClient) {
    drawMetaRow('اسم العميل:', res.clientName || 'غير محدد');
  }
  drawMetaRow('نوع العربية:', res.vehicleType || 'غير محدد');
  drawMetaRow('اسم المندوب:', repName || 'مندوب TAGADDOD');

  // 3 Result Metrics
  const boxTop = showClient ? 465 : 415;
  const boxW = (width - 144 - 36) / 3;
  const metrics = [
    {label: 'نسبة المياه', val: `${res.waterPct.toFixed(2)}%`},
    {label: 'نسبة الرواسب', val: `${res.sedimentPct.toFixed(2)}%`},
    {label: 'نسبة الأحماض', val: `${res.acidPct.toFixed(2)}%`},
  ];

  metrics.forEach((m, idx) => {
    const x = width - 72 - boxW - idx * (boxW + 18);
    ctx.fillStyle = '#F4EEF2';
    drawRoundRect(ctx, x, boxTop, boxW, 175, 24);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#DECBD4';
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#4A433E';
    ctx.font = '700 22px Cairo, sans-serif';
    ctx.fillText(m.label, x + boxW / 2, boxTop + 56);

    ctx.fillStyle = '#7D0F2E';
    ctx.font = '800 40px Cairo, sans-serif';
    ctx.fillText(m.val, x + boxW / 2, boxTop + 126);
  });

  // Deduction Hero Box
  const dedTop = boxTop + 210;
  ctx.fillStyle = '#7D0F2E';
  drawRoundRect(ctx, 130, dedTop, width - 260, 175, 28);
  ctx.fill();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#FDE68A';
  ctx.font = '700 25px Cairo, sans-serif';
  ctx.fillText('إجمالي الخصم بالطن (كجم / طن)', width / 2, dedTop + 58);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 66px Cairo, sans-serif';
  ctx.fillText(`${res.deductionPerTon} كجم`, width / 2, dedTop + 136);

  // Rule Footer
  ctx.fillStyle = '#5E554F';
  ctx.font = '600 18px Cairo, sans-serif';
  ctx.fillText(
    'السماح للأحماض 3%، والسماح للمياه والرواسب معًا 2% (كل 1% زيادة = 10 كجم/طن)',
    width / 2,
    height - 96
  );

  ctx.fillStyle = '#8E8387';
  ctx.font = '700 16px Cairo, sans-serif';
  ctx.fillText('TAGADDOD Fleet Operations', width / 2, height - 62);

  const safeClient = (showClient ? res.clientName : 'sample').replace(/[^\w\u0600-\u06FF-]+/g, '_');
  return shareOrDownloadCanvas(
    canvas,
    `analysis_${safeClient}_${Date.now()}.png`,
    'تقرير تحليل عينة زيت - TAGADDOD'
  );
}

export async function generateAndShareSettlementImage(
  settlement: Settlement
): Promise<'shared' | 'downloaded'> {
  if (document.fonts?.ready) {
    await document.fonts.ready.catch(() => {});
  }

  const expenses = Array.isArray(settlement.expenses) ? settlement.expenses : [];
  const totalExpenses = expenses.reduce(
    (sum, e) => sum + Number(e.amount || 0) + Number(e.gratuity || 0),
    0
  );
  const totalAvailable =
    Number(settlement.receivedToday || 0) + Number(settlement.priorBalance || 0);
  const netBalance = totalAvailable - totalExpenses;

  const visibleExpenses = expenses.slice(0, 10);
  const width = 920;
  const height = Math.max(820, 520 + visibleExpenses.length * 54 + 180);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('تعذر تهيئة لوحة الرسم.');

  ctx.direction = 'rtl';
  ctx.fillStyle = '#F4F5F8';
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = '#FFFFFF';
  drawRoundRect(ctx, 32, 32, width - 64, height - 64, 30);
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#047857';
  ctx.stroke();

  ctx.fillStyle = '#047857';
  drawRoundRect(ctx, 32, 32, width - 64, 145, 30);
  ctx.fill();
  ctx.fillRect(32, 130, width - 64, 47);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 34px Cairo, sans-serif';
  ctx.fillText(
    settlement.isCustody ? 'بيان مصاريف البسكول والعهدة' : 'بيان تسوية العهدة اليومية',
    width / 2,
    98
  );
  ctx.fillStyle = '#D1FAE5';
  ctx.font = '700 20px Cairo, sans-serif';
  ctx.fillText(`${settlement.repName} · ${settlement.date}`, width / 2, 144);

  // Summary cards
  const cards = [
    {label: 'المستلم / الوارد', val: `${Number(settlement.receivedToday || 0).toLocaleString('ar-EG')} ج`},
    {label: 'رصيد سابق', val: `${Number(settlement.priorBalance || 0).toLocaleString('ar-EG')} ج`},
    {label: 'إجمالي المصروف', val: `${totalExpenses.toLocaleString('ar-EG')} ج`},
  ];
  const cardW = (width - 128 - 28) / 3;
  cards.forEach((c, i) => {
    const x = width - 64 - cardW - i * (cardW + 14);
    ctx.fillStyle = '#ECFDF5';
    drawRoundRect(ctx, x, 206, cardW, 118, 20);
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#065F46';
    ctx.font = '700 18px Cairo, sans-serif';
    ctx.fillText(c.label, x + cardW / 2, 248);
    ctx.fillStyle = '#0F2942';
    ctx.font = '800 28px Cairo, sans-serif';
    ctx.fillText(c.val, x + cardW / 2, 298);
  });

  // Expense list
  let y = 370;
  ctx.textAlign = 'right';
  ctx.fillStyle = '#1E1A18';
  ctx.font = '800 22px Cairo, sans-serif';
  ctx.fillText('بنود المصروفات:', width - 68, y);
  y += 34;

  visibleExpenses.forEach((exp, idx) => {
    ctx.fillStyle = idx % 2 === 0 ? '#F8FAFC' : '#FFFFFF';
    drawRoundRect(ctx, 64, y, width - 128, 46, 12);
    ctx.fill();

    ctx.textAlign = 'right';
    ctx.fillStyle = '#1E1A18';
    ctx.font = '700 19px Cairo, sans-serif';
    ctx.fillText(`${idx + 1}. ${exp.name}`, width - 86, y + 30);

    const amtText =
      exp.gratuity && exp.gratuity > 0
        ? `${exp.amount} + إكرامية ${exp.gratuity} ج`
        : `${exp.amount} ج`;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#047857';
    ctx.font = '800 19px Cairo, sans-serif';
    ctx.fillText(amtText, 86, y + 30);
    y += 54;
  });

  // Net Remaining Box
  const netTop = y + 20;
  ctx.fillStyle = netBalance >= 0 ? '#0F2942' : '#7D0F2E';
  drawRoundRect(ctx, 140, netTop, width - 280, 112, 24);
  ctx.fill();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#FCD34D';
  ctx.font = '700 20px Cairo, sans-serif';
  ctx.fillText('المتبقي في العهدة', width / 2, netTop + 42);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 38px Cairo, sans-serif';
  ctx.fillText(`${netBalance.toLocaleString('ar-EG')} جنيه`, width / 2, netTop + 88);

  return shareOrDownloadCanvas(
    canvas,
    `settlement_${settlement.date}_${Date.now()}.png`,
    'تسوية العهدة - TAGADDOD'
  );
}
