import {LabSampleResult, SettlementExpense} from '../types';
import {formatMoney, formatShareDate} from './sheetsApi';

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

interface RaisedStyle {
  radius: number;
  top: string;
  bottom: string;
  shadowColor?: string;
  shadowBlur?: number;
  shadowOffsetX?: number;
  shadowOffsetY?: number;
  highlight?: string;
  highlightHeight?: number;
  edge?: string;
  edgeHeight?: number;
  hairline?: string;
}

/**
 * A surface that stands off the page: soft drop shadow, bright top edge,
 * darker bottom edge. Shared by the analysis and the settlement share images
 * so both speak the same depth language.
 */
function paintRaisedSurface(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  style: RaisedStyle
): void {
  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, style.radius);
  if (style.shadowColor) {
    ctx.shadowColor = style.shadowColor;
    ctx.shadowBlur = style.shadowBlur ?? 0;
    ctx.shadowOffsetX = style.shadowOffsetX ?? 0;
    ctx.shadowOffsetY = style.shadowOffsetY ?? 0;
  }
  const body = ctx.createLinearGradient(0, y, 0, y + h);
  body.addColorStop(0, style.top);
  body.addColorStop(1, style.bottom);
  ctx.fillStyle = body;
  ctx.fill();
  ctx.restore();

  const lift = Math.min(style.highlightHeight ?? 26, h / 3);
  const lip = Math.min(style.edgeHeight ?? 10, h / 3);

  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, style.radius);
  ctx.clip();
  const highlight = ctx.createLinearGradient(0, y, 0, y + lift);
  highlight.addColorStop(0, style.highlight ?? 'rgba(255,255,255,0.55)');
  highlight.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = highlight;
  ctx.fillRect(x, y, w, lift);

  const edge = ctx.createLinearGradient(0, y + h - lip, 0, y + h);
  edge.addColorStop(0, 'rgba(0,0,0,0)');
  edge.addColorStop(1, style.edge ?? 'rgba(0,0,0,0.12)');
  ctx.fillStyle = edge;
  ctx.fillRect(x, y + h - lip, w, lip);
  ctx.restore();

  if (style.hairline) {
    ctx.save();
    drawRoundedRect(ctx, x + 0.75, y + 0.75, w - 1.5, h - 1.5, style.radius);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = style.hairline;
    ctx.stroke();
    ctx.restore();
  }
}

interface TrayStyle {
  top: string;
  mid: string;
  bottom: string;
  inner: string;
  lip: string;
  hairline: string;
}

/** A sunken tray: body with a shadow along its top inside edge. */
function paintRecessedTray(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  style: TrayStyle
): void {
  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, radius);
  const body = ctx.createLinearGradient(0, y, 0, y + h);
  body.addColorStop(0, style.top);
  body.addColorStop(0.4, style.mid);
  body.addColorStop(1, style.bottom);
  ctx.fillStyle = body;
  ctx.fill();
  ctx.restore();

  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, radius);
  ctx.clip();
  const inner = ctx.createLinearGradient(0, y, 0, y + 24);
  inner.addColorStop(0, style.inner);
  inner.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = inner;
  ctx.fillRect(x, y, w, 24);
  const lip = ctx.createLinearGradient(0, y + h - 8, 0, y + h);
  lip.addColorStop(0, 'rgba(255,255,255,0)');
  lip.addColorStop(1, style.lip);
  ctx.fillStyle = lip;
  ctx.fillRect(x, y + h - 8, w, 8);
  ctx.restore();

  ctx.save();
  drawRoundedRect(ctx, x + 0.75, y + 0.75, w - 1.5, h - 1.5, radius);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = style.hairline;
  ctx.stroke();
  ctx.restore();
}

/**
 * Surface treatment for the analysis share image. The figures, labels and
 * layout never change with it — only the page, the sheet and the depth cues.
 */
export type ShareSurface = 'cream' | 'night' | 'clean';

interface SurfaceStyle {
  page: {top: string; mid: string; bottom: string; glow: string};
  sheet: RaisedStyle;
  block: RaisedStyle;
  blockGloss: string;
  tray: TrayStyle;
  tile: RaisedStyle;
  /** The settlement sheet and its summary rows share the same surface. */
  panel: RaisedStyle;
  summary: RaisedStyle;
}

/** Ali's pick: the app's night surface. */
const DEFAULT_SHARE_SURFACE: ShareSurface = 'night';

const SURFACES: Record<ShareSurface, SurfaceStyle> = {
  // Warm cream studio backdrop, white sheet, burgundy block.
  cream: {
    page: {
      top: '#F4EDE4',
      mid: '#EBE0D2',
      bottom: '#DED0BE',
      glow: 'rgba(255,255,255,0.55)',
    },
    sheet: {
      radius: 44,
      top: '#FFFFFF',
      bottom: '#FBF6EF',
      shadowColor: 'rgba(93,64,38,0.34)',
      shadowBlur: 60,
      shadowOffsetY: 26,
      highlight: 'rgba(255,255,255,0.95)',
      highlightHeight: 30,
      edge: 'rgba(120,90,60,0.10)',
      edgeHeight: 14,
      hairline: 'rgba(255,255,255,0.85)',
    },
    block: {
      radius: 44,
      top: '#A6204C',
      bottom: '#780E2D',
      shadowColor: 'rgba(92,8,34,0.32)',
      shadowBlur: 26,
      shadowOffsetY: 12,
      highlight: 'rgba(255,255,255,0.22)',
      highlightHeight: 22,
      edge: 'rgba(0,0,0,0.38)',
      edgeHeight: 12,
      hairline: 'rgba(255,255,255,0.16)',
    },
    blockGloss: 'rgba(255,255,255,0.14)',
    tray: {
      top: '#DCD3C7',
      mid: '#E9E2D8',
      bottom: '#F3EEE7',
      inner: 'rgba(118,92,66,0.30)',
      lip: 'rgba(255,255,255,0.75)',
      hairline: 'rgba(255,255,255,0.55)',
    },
    tile: {
      radius: 32,
      top: '#FFFFFF',
      bottom: '#F4EEE5',
      shadowColor: 'rgba(74,50,28,0.26)',
      shadowBlur: 18,
      shadowOffsetY: 9,
      highlight: 'rgba(255,255,255,0.95)',
      highlightHeight: 20,
      edge: 'rgba(90,65,40,0.12)',
      edgeHeight: 10,
      hairline: 'rgba(122,96,70,0.10)',
    },
    panel: {
      radius: 28,
      top: '#FFFFFF',
      bottom: '#FBF6EF',
      shadowColor: 'rgba(93,64,38,0.32)',
      shadowBlur: 44,
      shadowOffsetY: 20,
      highlight: 'rgba(255,255,255,0.95)',
      highlightHeight: 26,
      edge: 'rgba(120,90,60,0.10)',
      edgeHeight: 12,
      hairline: 'rgba(255,255,255,0.85)',
    },
    summary: {
      radius: 12,
      top: '#FFFFFF',
      bottom: '#F3EDE5',
      shadowColor: 'rgba(74,50,28,0.18)',
      shadowBlur: 9,
      shadowOffsetY: 4,
      highlight: 'rgba(255,255,255,0.95)',
      highlightHeight: 14,
      edge: 'rgba(90,65,40,0.12)',
      edgeHeight: 8,
      hairline: 'rgba(122,96,70,0.16)',
    },
  },
  // The app's night surface: near-black teal page, the sheet as a lit object on it.
  night: {
    page: {
      top: '#04191C',
      mid: '#0A2429',
      bottom: '#03100F',
      glow: 'rgba(18,167,154,0.32)',
    },
    sheet: {
      radius: 44,
      top: '#FFFFFF',
      bottom: '#EFF4F3',
      shadowColor: 'rgba(0,0,0,0.62)',
      shadowBlur: 74,
      shadowOffsetY: 36,
      highlight: 'rgba(255,255,255,1)',
      highlightHeight: 34,
      edge: 'rgba(0,20,22,0.22)',
      edgeHeight: 16,
      hairline: 'rgba(255,255,255,0.95)',
    },
    block: {
      radius: 44,
      top: '#AB2350',
      bottom: '#6B0A26',
      shadowColor: 'rgba(0,0,0,0.58)',
      shadowBlur: 30,
      shadowOffsetY: 14,
      highlight: 'rgba(255,255,255,0.26)',
      highlightHeight: 24,
      edge: 'rgba(0,0,0,0.45)',
      edgeHeight: 14,
      hairline: 'rgba(255,255,255,0.18)',
    },
    blockGloss: 'rgba(255,255,255,0.16)',
    tray: {
      top: '#CDD9D8',
      mid: '#DEE7E6',
      bottom: '#EDF2F1',
      inner: 'rgba(10,50,52,0.30)',
      lip: 'rgba(255,255,255,0.80)',
      hairline: 'rgba(255,255,255,0.50)',
    },
    tile: {
      radius: 32,
      top: '#FFFFFF',
      bottom: '#F1F6F5',
      shadowColor: 'rgba(4,28,30,0.34)',
      shadowBlur: 22,
      shadowOffsetY: 10,
      highlight: 'rgba(255,255,255,1)',
      highlightHeight: 22,
      edge: 'rgba(8,40,42,0.14)',
      edgeHeight: 10,
      hairline: 'rgba(8,40,42,0.10)',
    },
    panel: {
      radius: 28,
      top: '#FFFFFF',
      bottom: '#EFF4F3',
      shadowColor: 'rgba(0,0,0,0.62)',
      shadowBlur: 60,
      shadowOffsetY: 28,
      highlight: 'rgba(255,255,255,1)',
      highlightHeight: 30,
      edge: 'rgba(0,20,22,0.22)',
      edgeHeight: 14,
      hairline: 'rgba(255,255,255,0.95)',
    },
    summary: {
      radius: 12,
      top: '#FFFFFF',
      bottom: '#F1F6F5',
      shadowColor: 'rgba(4,28,30,0.36)',
      shadowBlur: 14,
      shadowOffsetY: 6,
      highlight: 'rgba(255,255,255,1)',
      highlightHeight: 14,
      edge: 'rgba(8,40,42,0.16)',
      edgeHeight: 8,
      hairline: 'rgba(8,40,42,0.12)',
    },
  },
  // Flat, crisp, near-shadowless: the version that stays sharp in a chat preview.
  clean: {
    page: {
      top: '#F8F8F6',
      mid: '#F8F8F6',
      bottom: '#F4F4F1',
      glow: 'rgba(255,255,255,0)',
    },
    sheet: {
      radius: 40,
      top: '#FFFFFF',
      bottom: '#FFFFFF',
      shadowColor: 'rgba(16,22,28,0.10)',
      shadowBlur: 18,
      shadowOffsetY: 6,
      highlight: 'rgba(255,255,255,0)',
      highlightHeight: 16,
      edge: 'rgba(16,22,28,0.03)',
      edgeHeight: 8,
      hairline: 'rgba(16,22,28,0.08)',
    },
    block: {
      radius: 36,
      top: '#8C1235',
      bottom: '#8C1235',
      shadowColor: 'rgba(140,18,53,0.14)',
      shadowBlur: 10,
      shadowOffsetY: 3,
      highlight: 'rgba(255,255,255,0)',
      highlightHeight: 14,
      edge: 'rgba(0,0,0,0)',
      edgeHeight: 8,
      hairline: 'rgba(255,255,255,0.12)',
    },
    blockGloss: 'rgba(255,255,255,0)',
    tray: {
      top: '#F0F0ED',
      mid: '#F3F3F0',
      bottom: '#F6F6F3',
      inner: 'rgba(16,22,28,0.05)',
      lip: 'rgba(255,255,255,0)',
      hairline: 'rgba(16,22,28,0.04)',
    },
    tile: {
      radius: 28,
      top: '#FFFFFF',
      bottom: '#FFFFFF',
      shadowColor: 'rgba(16,22,28,0.07)',
      shadowBlur: 8,
      shadowOffsetY: 2,
      highlight: 'rgba(255,255,255,0)',
      highlightHeight: 14,
      edge: 'rgba(16,22,28,0.02)',
      edgeHeight: 8,
      hairline: 'rgba(16,22,28,0.10)',
    },
    panel: {
      radius: 24,
      top: '#FFFFFF',
      bottom: '#FFFFFF',
      shadowColor: 'rgba(16,22,28,0.10)',
      shadowBlur: 16,
      shadowOffsetY: 5,
      highlight: 'rgba(255,255,255,0)',
      highlightHeight: 14,
      edge: 'rgba(16,22,28,0.03)',
      edgeHeight: 8,
      hairline: 'rgba(16,22,28,0.08)',
    },
    summary: {
      radius: 10,
      top: '#FFFFFF',
      bottom: '#FFFFFF',
      shadowColor: 'rgba(16,22,28,0.06)',
      shadowBlur: 6,
      shadowOffsetY: 2,
      highlight: 'rgba(255,255,255,0)',
      highlightHeight: 10,
      edge: 'rgba(16,22,28,0.02)',
      edgeHeight: 6,
      hairline: 'rgba(16,22,28,0.10)',
    },
  },
};

function fmtWeightDisplay(v: number): string {
  return Number.isInteger(v) ? String(v) : Number(v).toFixed(2).replace(/\.?0+$/, '');
}

export async function generateAndShareAnalysisImage(
  res: LabSampleResult,
  hasClient: boolean,
  repName: string,
  surface: ShareSurface = DEFAULT_SHARE_SURFACE
): Promise<'shared' | 'downloaded'> {
  const base = SURFACES[surface] || SURFACES.cream;
  // Ali: no dark frame around the analysis card, and a deeper maroon block.
  const skin: SurfaceStyle = {
    ...base,
    page: {top: '#FFFFFF', mid: '#FFFFFF', bottom: '#FFFFFF', glow: 'rgba(255,255,255,0)'},
    sheet: {...base.sheet, shadowColor: 'rgba(60,40,30,0.20)', shadowBlur: 44, shadowOffsetY: 20},
    block: {...base.block, top: '#7C1030', bottom: '#480517'},
  };
  const sharedAt = new Date();
  const sharedDate = `${String(sharedAt.getDate()).padStart(2, '0')}/${String(
    sharedAt.getMonth() + 1
  ).padStart(2, '0')}/${sharedAt.getFullYear()}`;
  const hour = sharedAt.getHours();
  const sharedTime = `${hour % 12 || 12}:${String(sharedAt.getMinutes()).padStart(
    2,
    '0'
  )} ${hour >= 12 ? 'م' : 'ص'}`;

  const vehicleText = (res.vehicleType || '').trim();
  const hasVehicle = vehicleText.length > 0;

  // Wait for the app's fonts so the canvas never falls back to a system face.
  try {
    await document.fonts.ready;
  } catch {
    // Ignore: draw with whatever is already available.
  }

  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('تعذر إنشاء لوحة الصورة.');

  const W = canvas.width;
  const H = canvas.height;
  const mid = W / 2;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Page: the backdrop the sheet rests on, so it reads as a card on a surface.
  const pageGrad = ctx.createLinearGradient(0, 0, W * 0.4, H);
  pageGrad.addColorStop(0, skin.page.top);
  pageGrad.addColorStop(0.55, skin.page.mid);
  pageGrad.addColorStop(1, skin.page.bottom);
  ctx.fillStyle = pageGrad;
  ctx.fillRect(0, 0, W, H);

  const glow = ctx.createRadialGradient(W * 0.5, H * 0.2, 0, W * 0.5, H * 0.35, H * 0.9);
  glow.addColorStop(0, skin.page.glow);
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // The sheet itself: raised off the page, bright top edge, soft grounded shadow.
  paintRaisedSurface(ctx, 56, 48, W - 112, H - 104, skin.sheet);

  // Header
  ctx.direction = 'rtl';
  ctx.fillStyle = '#1f2937';
  ctx.font = "800 52px 'Cairo', 'Segoe UI', Tahoma, sans-serif";
  ctx.fillText('تحليل عينة', mid, 103);

  if (hasClient) {
    ctx.fillStyle = '#5C0E24';
    ctx.font = "800 56px 'Cairo', 'Segoe UI', Tahoma, sans-serif";
    ctx.fillText(res.clientName, mid, 183);
  }

  if (hasVehicle) {
    ctx.fillStyle = '#374151';
    ctx.font = "800 40px 'Cairo', 'Segoe UI', Tahoma, sans-serif";
    ctx.fillText(`(${vehicleText})`, mid, 260);
  }

  ctx.fillStyle = '#6b7280';
  ctx.font = "600 32px 'Cairo', 'Segoe UI', Tahoma, sans-serif";
  const shareDetails = `${repName ? `المندوب: ${repName}  |  ` : ''}التاريخ: \u200E${sharedDate}\u200E  |  الوقت: \u200E${sharedTime}\u200E`;
  ctx.fillText(shareDetails, mid, 341);

  ctx.strokeStyle = '#d1d5db';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(126, 387);
  ctx.lineTo(954, 387);
  ctx.stroke();

  // Deduction first — the number the customer is looking for.
  paintRaisedSurface(ctx, 86, 419, 908, 303, skin.block);

  // Gloss: a soft light pooling at the top of the block, so it reads as a moulded surface.
  ctx.save();
  drawRoundedRect(ctx, 86, 419, 908, 303, 44);
  ctx.clip();
  const deductionGloss = ctx.createRadialGradient(mid, 419, 10, mid, 419, 520);
  deductionGloss.addColorStop(0, skin.blockGloss);
  deductionGloss.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = deductionGloss;
  ctx.fillRect(86, 419, 908, 303);
  ctx.restore();

  ctx.direction = 'rtl';
  ctx.fillStyle = '#ffffff';
  ctx.font = "700 30px 'Cairo', 'Segoe UI', Tahoma, sans-serif";
  ctx.fillText('الخصم (كجم/طن)', mid, 479);

  ctx.direction = 'ltr';
  ctx.font = "800 132px 'JetBrains Mono', ui-monospace, monospace";
  ctx.fillText(String(res.deductionPerTon), mid, 575);

  ctx.direction = 'rtl';
  ctx.fillStyle = '#ffe4e6';
  ctx.font = "700 26px 'Cairo', 'Segoe UI', Tahoma, sans-serif";
  ctx.fillText('كجم / طن', mid, 671);

  // Results + weights, in the same card system the analysis screen uses.
  const drawTray = (x: number, y: number, w: number, h: number) => {
    paintRecessedTray(ctx, x, y, w, h, 44, skin.tray);
  };

  const drawCard = (x: number, y: number, w: number, h: number) => {
    paintRaisedSurface(ctx, x, y, w, h, skin.tile);
  };

  // Ratios: three cards, read right to left — water, sediment, acids.
  drawTray(86, 748, 908, 228);
  const ratioCards = [
    {label: 'نسبة الأحماض', value: `${res.acidPct.toFixed(2)}%`, x: 111},
    {label: 'نسبة الرواسب', value: `${res.sedimentPct.toFixed(2)}%`, x: 404},
    {label: 'نسبة المياه', value: `${res.waterPct.toFixed(2)}%`, x: 698},
  ];
  ratioCards.forEach((item) => {
    drawCard(item.x, 772, 271, 180);
    ctx.direction = 'rtl';
    ctx.fillStyle = '#1d242e';
    ctx.font = "800 27px 'Cairo', 'Segoe UI', Tahoma, sans-serif";
    ctx.fillText(item.label, item.x + 271 / 2, 829);
    ctx.direction = 'ltr';
    ctx.fillStyle = '#891336';
    ctx.font = "800 58px 'JetBrains Mono', ui-monospace, monospace";
    ctx.fillText(item.value, item.x + 271 / 2, 901);
  });

  // Weights: four cards, read right to left.
  drawTray(86, 1000, 908, 212);
  const weightCards = [
    {label: 'وزن الرواسب', value: fmtWeightDisplay(res.sedimentWeight), x: 111},
    {label: 'بعد الغليان', value: fmtWeightDisplay(res.afterBoil), x: 331},
    {label: 'قبل الغليان', value: fmtWeightDisplay(res.beforeBoil), x: 551},
    {label: 'وزن فارغ', value: fmtWeightDisplay(res.emptyWeight), x: 771},
  ];
  weightCards.forEach((item) => {
    drawCard(item.x, 1024, 198, 164);
    ctx.direction = 'rtl';
    ctx.fillStyle = '#1d242e';
    ctx.font = "800 27px 'Cairo', 'Segoe UI', Tahoma, sans-serif";
    ctx.fillText(item.label, item.x + 198 / 2, 1082);
    ctx.direction = 'ltr';
    ctx.fillStyle = '#090f1b';
    ctx.font = "800 42px 'JetBrains Mono', ui-monospace, monospace";
    ctx.fillText(item.value, item.x + 198 / 2, 1145);
  });

  ctx.direction = 'ltr';
  ctx.fillStyle = '#6b7280';
  ctx.font = "700 22px 'Plus Jakarta Sans', 'Segoe UI', Tahoma, sans-serif";
  ctx.fillText('Built By Ali Ragab', mid, 1275);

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

export async function generateAndShareSettlementImage(
  settlement: {
    date: string;
    repName: string;
    receivedToday: number;
    priorBalance: number;
    expenses: SettlementExpense[];
  },
  surface: ShareSurface = DEFAULT_SHARE_SURFACE
): Promise<'shared' | 'downloaded' | 'aborted'> {
  const skin = SURFACES[surface] || SURFACES[DEFAULT_SHARE_SURFACE];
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

  // Warm backdrop + one raised sheet, the same surface language as the analysis image.
  const settlementPage = context.createLinearGradient(0, 0, width * 0.4, height);
  settlementPage.addColorStop(0, skin.page.top);
  settlementPage.addColorStop(0.55, skin.page.mid);
  settlementPage.addColorStop(1, skin.page.bottom);
  context.fillStyle = settlementPage;
  context.fillRect(0, 0, width, height);

  const settlementGlow = context.createRadialGradient(
    width * 0.5,
    height * 0.12,
    0,
    width * 0.5,
    height * 0.25,
    height * 0.85
  );
  settlementGlow.addColorStop(0, skin.page.glow);
  settlementGlow.addColorStop(1, 'rgba(255,255,255,0)');
  context.fillStyle = settlementGlow;
  context.fillRect(0, 0, width, height);

  paintRaisedSurface(context, 18, 10, width - 36, height - 16, skin.panel);

  context.direction = 'rtl';

  context.textAlign = 'center';
  context.save();
  context.shadowColor = 'rgba(120,12,20,0.28)';
  context.shadowBlur = 8;
  context.shadowOffsetY = 3;
  context.fillStyle = '#e11d21';
  context.font = "900 38px 'Plus Jakarta Sans', 'Segoe UI', Tahoma, sans-serif";
  context.fillText('TAGADDOD', width / 2, 46);
  context.restore();

  const dateBoxTop = 62;
  const dateBoxHeight = 44;
  context.fillStyle = '#FFFFFF';
  context.fillRect(left, dateBoxTop, tableWidth, dateBoxHeight);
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

  const headerFill = context.createLinearGradient(0, y, 0, y + headerRowHeight);
  headerFill.addColorStop(0, '#E7EAEF');
  headerFill.addColorStop(1, '#C6CCD6');
  context.fillStyle = headerFill;
  context.fillRect(left, y, tableWidth, headerRowHeight);
  context.strokeStyle = '#111827';
  context.lineWidth = 2.5;
  context.strokeRect(left, y, tableWidth, headerRowHeight);

  context.save();
  context.beginPath();
  context.rect(left, y, tableWidth, headerRowHeight);
  context.clip();
  const headerGloss = context.createLinearGradient(0, y, 0, y + 12);
  headerGloss.addColorStop(0, 'rgba(255,255,255,0.9)');
  headerGloss.addColorStop(1, 'rgba(255,255,255,0)');
  context.fillStyle = headerGloss;
  context.fillRect(left, y, tableWidth, 12);
  context.restore();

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

    const rowFill = context.createLinearGradient(0, y, 0, y + dataRowHeight);
    if (isFilled) {
      rowFill.addColorStop(0, '#C6EBd3');
      rowFill.addColorStop(1, '#A9DCBB');
    } else {
      rowFill.addColorStop(0, '#FFFFFF');
      rowFill.addColorStop(1, '#F7F4EF');
    }
    context.fillStyle = rowFill;
    context.fillRect(left, y, tableWidth, dataRowHeight);

    if (isFilled) {
      context.save();
      context.beginPath();
      context.rect(left, y, tableWidth, dataRowHeight);
      context.clip();
      const rowGloss = context.createLinearGradient(0, y, 0, y + 9);
      rowGloss.addColorStop(0, 'rgba(255,255,255,0.75)');
      rowGloss.addColorStop(1, 'rgba(255,255,255,0)');
      context.fillStyle = rowGloss;
      context.fillRect(left, y, tableWidth, 9);
      context.restore();
    }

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
    paintRaisedSurface(context, left, y + 2, tableWidth, summaryRowHeight - 4, skin.summary);

    context.beginPath();
    context.moveTo(amtDivider, y + 8);
    context.lineTo(amtDivider, y + summaryRowHeight - 8);
    context.strokeStyle = 'rgba(17,24,39,0.22)';
    context.lineWidth = 1.5;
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
  context.fillText('Built By Ali Ragab', width / 2, height - 18);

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


/* ------------------------------------------------------------------ *
 * Day-close share image: the invoice cropped to its paper, with the
 * approved caption band + results strip appended at that width.
 * ------------------------------------------------------------------ */

export interface CropRect {
  /** Normalised to the photo: 0..1 from the left and from the top. */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ClosingShareImageInput {
  /** The invoice photo as it arrived. Cropped to the paper when compositing. */
  photoDataUrl: string;
  /** The box he set by hand in the crop step. Wins over the detector. */
  crop?: CropRect | null;
  clientName: string;
  vehicleType?: string;
  /** YYYY-MM-DD from the closing form. */
  date: string;
  repName: string;
  analysis?: LabSampleResult | null;
  /** The rep adopted the factory analysis: the strip carries the words, not figures. */
  factoryAnalysis?: boolean;
}

interface TextSegment {
  text: string;
  font: string;
  color: string;
  dir?: 'rtl' | 'ltr';
}

function measureSegment(ctx: CanvasRenderingContext2D, seg: TextSegment): number {
  ctx.font = seg.font;
  return ctx.measureText(seg.text).width;
}

function measureSegments(ctx: CanvasRenderingContext2D, segs: TextSegment[]): number {
  return segs.reduce((sum, seg) => sum + measureSegment(ctx, seg), 0);
}

/** Lays segments right to left from a centred line, so Arabic and Latin never swap places. */
function drawSegmentsCentered(
  ctx: CanvasRenderingContext2D,
  segs: TextSegment[],
  centerX: number,
  baselineY: number
): void {
  const total = measureSegments(ctx, segs);
  let x = centerX + total / 2;
  segs.forEach((seg) => {
    ctx.font = seg.font;
    ctx.fillStyle = seg.color;
    ctx.direction = seg.dir || 'rtl';
    ctx.textAlign = 'right';
    ctx.fillText(seg.text, x, baselineY);
    x -= measureSegment(ctx, seg);
  });
}

function wrapAtoms(
  ctx: CanvasRenderingContext2D,
  atoms: TextSegment[],
  maxWidth: number
): TextSegment[][] {
  const lines: TextSegment[][] = [];
  let current: TextSegment[] = [];
  let currentWidth = 0;
  atoms.forEach((atom) => {
    const atomWidth = measureSegment(ctx, atom);
    const spaceSeg: TextSegment = {text: ' ', font: atom.font, color: atom.color};
    const spaceWidth = current.length > 0 ? measureSegment(ctx, spaceSeg) : 0;
    if (current.length > 0 && currentWidth + spaceWidth + atomWidth > maxWidth) {
      lines.push(current);
      current = [atom];
      currentWidth = atomWidth;
      return;
    }
    if (current.length > 0) {
      current.push(spaceSeg);
      currentWidth += spaceWidth;
    }
    current.push(atom);
    currentWidth += atomWidth;
  });
  if (current.length > 0) lines.push(current);
  return lines;
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('تعذر قراءة صورة الفاتورة.'));
    img.src = src;
  });
}

/**
 * The phone photo frames the whole scene - floor, hands, tailgate - with the
 * invoice paper somewhere inside it. Find the paper and hand back the crop, so
 * the shared image is mostly the document and the results stay legible when
 * WhatsApp shrinks it. Never fails: when the detection is not convincing the
 * whole photo is used.
 */
function detectDocumentRect(img: HTMLImageElement): {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
} {
  const sw = img.naturalWidth || img.width;
  const sh = img.naturalHeight || img.height;
  const full = {sx: 0, sy: 0, sw, sh};
  if (!sw || !sh) return full;
  try {
    const target = 220;
    const ratio = Math.min(1, target / Math.max(sw, sh));
    const w = Math.max(32, Math.round(sw * ratio));
    const h = Math.max(32, Math.round(sh * ratio));
    const probe = document.createElement('canvas');
    probe.width = w;
    probe.height = h;
    const cx = probe.getContext('2d', {willReadFrequently: true});
    if (!cx) return full;
    cx.drawImage(img, 0, 0, w, h);
    const {data} = cx.getImageData(0, 0, w, h);

    // Paper: bright and close to neutral. Hands and floor lose on one of the two.
    const mask = new Uint8Array(w * h);
    let paperCount = 0;
    for (let i = 0; i < w * h; i += 1) {
      const r = data[i * 4];
      const g = data[i * 4 + 1];
      const b = data[i * 4 + 2];
      const hi = Math.max(r, g, b);
      const lo = Math.min(r, g, b);
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const sat = hi === 0 ? 0 : (hi - lo) / hi;
      if (lum >= 140 && sat <= 0.26) {
        mask[i] = 1;
        paperCount += 1;
      }
    }
    if (paperCount < w * h * 0.08) return full;

    // Keep the largest connected region so a bright patch elsewhere cannot stretch
    // the crop across the whole photo.
    const seen = new Uint8Array(w * h);
    const queue = new Int32Array(w * h);
    let best = {x0: 0, y0: 0, x1: 0, y1: 0, size: 0};
    for (let start = 0; start < w * h; start += 1) {
      if (!mask[start] || seen[start]) continue;
      let head = 0;
      let tail = 0;
      queue[tail += 1] = start;
      seen[start] = 1;
      let x0 = w;
      let y0 = h;
      let x1 = 0;
      let y1 = 0;
      let size = 0;
      while (head < tail) {
        const idx = queue[head += 1];
        const x = idx % w;
        const y = (idx - x) / w;
        size += 1;
        if (x < x0) x0 = x;
        if (y < y0) y0 = y;
        if (x > x1) x1 = x;
        if (y > y1) y1 = y;
        if (x > 0 && mask[idx - 1] && !seen[idx - 1]) {
          seen[idx - 1] = 1;
          queue[tail += 1] = idx - 1;
        }
        if (x < w - 1 && mask[idx + 1] && !seen[idx + 1]) {
          seen[idx + 1] = 1;
          queue[tail += 1] = idx + 1;
        }
        if (y > 0 && mask[idx - w] && !seen[idx - w]) {
          seen[idx - w] = 1;
          queue[tail += 1] = idx - w;
        }
        if (y < h - 1 && mask[idx + w] && !seen[idx + w]) {
          seen[idx + w] = 1;
          queue[tail += 1] = idx + w;
        }
      }
      if (size > best.size) best = {x0, y0, x1, y1, size};
    }
    if (!best.size) return full;

    const frame = w * h;
    if (best.size < frame * 0.1) return full;
    const cropW = (best.x1 - best.x0 + 1) / w;
    const cropH = (best.y1 - best.y0 + 1) / h;
    // Already tight, or a sliver: leave the photo alone.
    if (cropW > 0.94 && cropH > 0.94) return full;
    if (cropW < 0.22 || cropH < 0.18) return full;

    // The paper's own edge is the edge of the image: drop any border row or
    // column that is mostly not paper, so a strip of floor cannot ride along.
    let bx0 = best.x0;
    let bx1 = best.x1;
    let by0 = best.y0;
    let by1 = best.y1;
    const span = () => (bx1 - bx0 + 1) * (by1 - by0 + 1);
    const colPaper = (x: number) => {
      let count = 0;
      for (let y = by0; y <= by1; y += 1) if (mask[y * w + x]) count += 1;
      return count / (by1 - by0 + 1);
    };
    const rowPaper = (y: number) => {
      let count = 0;
      for (let x = bx0; x <= bx1; x += 1) if (mask[y * w + x]) count += 1;
      return count / (bx1 - bx0 + 1);
    };
    let guard = 0;
    while (bx1 - bx0 > 12 && guard < 400 && colPaper(bx0) < 0.6) {
      bx0 += 1;
      guard += 1;
    }
    while (bx1 - bx0 > 12 && guard < 400 && colPaper(bx1) < 0.6) {
      bx1 -= 1;
      guard += 1;
    }
    while (by1 - by0 > 12 && guard < 400 && rowPaper(by0) < 0.6) {
      by0 += 1;
      guard += 1;
    }
    while (by1 - by0 > 12 && guard < 400 && rowPaper(by1) < 0.6) {
      by1 -= 1;
      guard += 1;
    }
    if (span() < w * h * 0.08) {
      bx0 = best.x0;
      bx1 = best.x1;
      by0 = best.y0;
      by1 = best.y1;
    }
    // A hair inside the edge, so a corner of a hand cannot peek in.
    const insetX = (bx1 - bx0 + 1) * 0.012;
    const insetY = (by1 - by0 + 1) * 0.012;
    const padX = 0;
    const padY = 0;
    const sx = Math.max(0, Math.floor(((bx0 + insetX - padX) / w) * sw));
    const sy = Math.max(0, Math.floor(((by0 + insetY - padY) / h) * sh));
    const ex = Math.min(sw, Math.ceil(((bx1 + 1 - insetX + padX) / w) * sw));
    const ey = Math.min(sh, Math.ceil(((by1 + 1 - insetY + padY) / h) * sh));
    const outW = ex - sx;
    const outH = ey - sy;
    if (outW < 40 || outH < 40) return full;
    return {sx, sy, sw: outW, sh: outH};
  } catch {
    return full;
  }
}

/**
 * The paper is what sits in the middle of the frame, whatever colour it is.
 * Seed on the centre patch and grow the region that looks like it. This is the
 * one that survives lilac paper and a dim truck bed, where the white-paper pass
 * latches onto a white footer band instead.
 */
function detectByCentreColour(img: HTMLImageElement): {sx: number; sy: number; sw: number; sh: number} | null {
  const sw = img.naturalWidth || img.width;
  const sh = img.naturalHeight || img.height;
  if (!sw || !sh) return null;
  try {
    const target = 200;
    const ratio = Math.min(1, target / Math.max(sw, sh));
    const w = Math.max(32, Math.round(sw * ratio));
    const h = Math.max(32, Math.round(sh * ratio));
    const probe = document.createElement('canvas');
    probe.width = w;
    probe.height = h;
    const cx = probe.getContext('2d', {willReadFrequently: true});
    if (!cx) return null;
    cx.drawImage(img, 0, 0, w, h);
    const {data} = cx.getImageData(0, 0, w, h);

    const at = (x: number, y: number) => {
      const i = (y * w + x) * 4;
      return [data[i], data[i + 1], data[i + 2]];
    };
    // Average a patch in the middle of the frame.
    const cx0 = Math.floor(w * 0.4);
    const cy0 = Math.floor(h * 0.4);
    const spanX = Math.max(2, Math.floor(w * 0.2));
    const spanY = Math.max(2, Math.floor(h * 0.2));
    let sr = 0;
    let sg = 0;
    let sb = 0;
    let n = 0;
    for (let y = cy0; y < cy0 + spanY; y += 1) {
      for (let x = cx0; x < cx0 + spanX; x += 1) {
        const [r, g, b] = at(x, y);
        sr += r;
        sg += g;
        sb += b;
        n += 1;
      }
    }
    if (!n) return null;
    const seed = [sr / n, sg / n, sb / n];
    const close = (r: number, g: number, b: number) =>
      Math.abs(r - seed[0]) <= 46 && Math.abs(g - seed[1]) <= 46 && Math.abs(b - seed[2]) <= 46;

    const mask = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i += 1) {
      if (close(data[i * 4], data[i * 4 + 1], data[i * 4 + 2])) mask[i] = 1;
    }

    const startIdx = Math.floor(h / 2) * w + Math.floor(w / 2);
    if (!mask[startIdx]) return null;
    const seen = new Uint8Array(w * h);
    const queue = new Int32Array(w * h);
    let head = 0;
    let tail = 0;
    queue[tail += 1] = startIdx;
    seen[startIdx] = 1;
    let x0 = w;
    let y0 = h;
    let x1 = 0;
    let y1 = 0;
    let size = 0;
    while (head < tail) {
      const idx = queue[head += 1];
      const x = idx % w;
      const y = (idx - x) / w;
      size += 1;
      if (x < x0) x0 = x;
      if (y < y0) y0 = y;
      if (x > x1) x1 = x;
      if (y > y1) y1 = y;
      if (x > 0 && mask[idx - 1] && !seen[idx - 1]) {
        seen[idx - 1] = 1;
        queue[tail += 1] = idx - 1;
      }
      if (x < w - 1 && mask[idx + 1] && !seen[idx + 1]) {
        seen[idx + 1] = 1;
        queue[tail += 1] = idx + 1;
      }
      if (y > 0 && mask[idx - w] && !seen[idx - w]) {
        seen[idx - w] = 1;
        queue[tail += 1] = idx - w;
      }
      if (y < h - 1 && mask[idx + w] && !seen[idx + w]) {
        seen[idx + w] = 1;
        queue[tail += 1] = idx + w;
      }
    }
    if (size < w * h * 0.08) return null;
    const sx = Math.max(0, Math.floor((x0 / w) * sw));
    const sy = Math.max(0, Math.floor((y0 / h) * sh));
    const ex = Math.min(sw, Math.ceil(((x1 + 1) / w) * sw));
    const ey = Math.min(sh, Math.ceil(((y1 + 1) / h) * sh));
    if (ex - sx < 40 || ey - sy < 40) return null;
    return {sx, sy, sw: ex - sx, sh: ey - sy};
  } catch {
    return null;
  }
}

/** The opening guess for the crop step, normalised so the UI can draw it. */
export async function suggestCropRect(photoDataUrl: string): Promise<CropRect> {
  const whole: CropRect = {x: 0, y: 0, w: 1, h: 1};
  try {
    const img = await loadImageElement(photoDataUrl);
    const sw = img.naturalWidth || img.width;
    const sh = img.naturalHeight || img.height;
    if (!sw || !sh) return whole;
    const white = detectDocumentRect(img);
    const colour = detectByCentreColour(img);
    // Whichever found more paper wins; the white pass is the fallback.
    const pick =
      colour && colour.sw * colour.sh > white.sw * white.sh ? colour : white;
    const rect = {
      x: pick.sx / sw,
      y: pick.sy / sh,
      w: pick.sw / sw,
      h: pick.sh / sh,
    };
    if (rect.w < 0.05 || rect.h < 0.05) return whole;
    return rect;
  } catch {
    return whole;
  }
}

const closingPct = (v: number) => `${Number(v || 0).toFixed(2)}%`;

/**
 * Draws the caption band and returns its height. Every type size is a fixed
 * fraction of the image width, so a 720px photo and a 1280px photo look the same.
 */
function drawClosingBand(
  ctx: CanvasRenderingContext2D,
  options: {
    top: number;
    width: number;
    s: number;
    repName: string;
    date: string;
    clientName: string;
    vehicleType: string;
  }
): number {
  const {top, width, s, repName, date, clientName, vehicleType} = options;
  const arabic = (weight: number, size: number) =>
    `${weight} ${size}px 'Cairo', 'Segoe UI', Tahoma, sans-serif`;
  const quietSize = 21 * s;
  const clientSize = 36 * s;
  const padTop = 20 * s;
  const padBottom = 16 * s;
  const padX = 34 * s;
  const quietLineHeight = quietSize * 1.55;
  const clientLineHeight = clientSize * 1.4;

  const quiet: TextSegment[] = [];
  if (repName) {
    quiet.push({text: 'المندوب: ', font: arabic(700, quietSize), color: '#6b7280'});
    quiet.push({text: repName, font: arabic(700, quietSize), color: '#6b7280', dir: 'ltr'});
    quiet.push({text: ' · ', font: arabic(700, quietSize), color: '#6b7280'});
  }
  quiet.push({text: formatShareDate(date), font: arabic(700, quietSize), color: '#6b7280', dir: 'ltr'});

  const atoms: TextSegment[] = [];
  clientName
    .split(/\s+/)
    .filter(Boolean)
    .forEach((word) => atoms.push({text: word, font: arabic(800, clientSize), color: '#881337'}));
  if (vehicleType) {
    atoms.push({text: `— (${vehicleType})`, font: arabic(700, clientSize * 0.8), color: '#6b102e'});
  }

  const lines = atoms.length > 0 ? wrapAtoms(ctx, atoms, width - padX * 2) : [];
  const height = padTop + quietLineHeight + lines.length * clientLineHeight + padBottom;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, top, width, height);
  ctx.textBaseline = 'alphabetic';
  const centerX = width / 2;
  drawSegmentsCentered(ctx, quiet, centerX, top + padTop + quietLineHeight * 0.72);
  let baseline = top + padTop + quietLineHeight + clientLineHeight * 0.78;
  lines.forEach((line) => {
    drawSegmentsCentered(ctx, line, centerX, baseline);
    baseline += clientLineHeight;
  });
  return height;
}

/** The results strip: three percentages and the deduction, or the factory stamp. Height is 0.228 of the width. */
function drawClosingStrip(
  ctx: CanvasRenderingContext2D,
  options: {
    top: number;
    width: number;
    s: number;
    analysis?: LabSampleResult | null;
    factoryAnalysis?: boolean;
  }
): number {
  const {top, width, s, analysis, factoryAnalysis} = options;
  const arabic = (weight: number, size: number) =>
    `${weight} ${size}px 'Cairo', 'Segoe UI', Tahoma, sans-serif`;
  const mono = (size: number) => `800 ${size}px 'JetBrains Mono', ui-monospace, monospace`;

  const stripHeight = width * 0.228;
  const pad = 20 * s;
  const gap = 15 * s;
  const radius = 22 * s;
  const border = Math.max(1, 2 * s);
  const labelSize = 32 * s;
  const valueSize = 54 * s;
  const unitSize = 21 * s;
  const factorySize = 28 * s;
  const labelGap = 11 * s;
  const unitGap = 6 * s;

  ctx.fillStyle = '#e9ebef';
  ctx.fillRect(0, top, width, stripHeight);

  const innerWidth = width - pad * 2;
  const cellTop = top + pad;
  const cellHeight = stripHeight - pad * 2;

  const drawCell = (x: number, w: number, fill: string, stroke: string) => {
    drawRoundedRect(ctx, x, cellTop, w, cellHeight, radius);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = border;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  };

  if (factoryAnalysis || !analysis) {
    drawCell(pad, innerWidth, '#891336', '#891336');
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = arabic(800, factorySize);
    ctx.fillText(
      'اعتماد تحليل المصنع',
      pad + innerWidth / 2,
      cellTop + cellHeight / 2 + factorySize * 0.36,
      innerWidth - 24 * s
    );
    return stripHeight;
  }

  const cellWidth = (innerWidth - gap * 3) / 4;
  const cells = [
    {label: 'الخصم', value: String(Math.round(Number(analysis.deductionPerTon) || 0)), tone: 'discount'},
    {label: 'أحماض', value: closingPct(analysis.acidPct), tone: 'pct'},
    {label: 'رواسب', value: closingPct(analysis.sedimentPct), tone: 'pct'},
    {label: 'مياه', value: closingPct(analysis.waterPct), tone: 'pct'},
  ];

  cells.forEach((cell, index) => {
    // Left to right: الخصم، أحماض، رواسب، مياه. The deduction is the filled
    // maroon tile with the unit under the number; the percentages stay light.
    const discount = cell.tone === 'discount';
    const x = pad + cellWidth * index + gap * index;
    drawCell(x, cellWidth, discount ? '#891336' : '#F9FAFC', discount ? '#891336' : '#d7dbe2');
    const cx = x + cellWidth / 2;
    const groupHeight =
      labelSize * 1.15 + labelGap + valueSize + (discount ? unitGap + unitSize * 1.15 : 0);
    const labelTop = cellTop + Math.max(14 * s, (cellHeight - groupHeight) / 2);

    ctx.textAlign = 'center';
    ctx.direction = 'rtl';
    ctx.fillStyle = discount ? '#ffffff' : '#891336';
    ctx.font = arabic(800, labelSize);
    ctx.fillText(cell.label, cx, labelTop + labelSize * 0.92, cellWidth - 12 * s);

    const valueBaseline = labelTop + labelSize * 1.15 + labelGap + valueSize * 0.78;
    ctx.direction = 'ltr';
    ctx.fillStyle = discount ? '#ffffff' : '#891336';
    ctx.font = mono(valueSize);
    ctx.fillText(cell.value, cx, valueBaseline, cellWidth - 10 * s);

    if (discount) {
      ctx.direction = 'rtl';
      ctx.fillStyle = '#ffffff';
      ctx.font = arabic(700, unitSize);
      ctx.fillText('كجم / طن', cx, valueBaseline + unitGap + unitSize * 0.95, cellWidth - 10 * s);
    }
  });

  return stripHeight;
}

export async function buildClosingShareImageDataUrl(
  input: ClosingShareImageInput
): Promise<string> {
  try {
    await document.fonts.ready;
  } catch {
    // Ignore: draw with whatever is already available.
  }

  const img = await loadImageElement(input.photoDataUrl);
  // The paper, not the whole scene: a phone photo of the invoice leaves floor and
  // hands around it, and the resulting tall image shrinks the results away.
  const natural = {
    sx: 0,
    sy: 0,
    sw: img.naturalWidth || img.width,
    sh: img.naturalHeight || img.height,
  };
  const manual = input.crop;
  const crop =
    manual && manual.w > 0.02 && manual.h > 0.02
      ? {
          sx: Math.max(0, Math.round(manual.x * natural.sw)),
          sy: Math.max(0, Math.round(manual.y * natural.sh)),
          sw: Math.max(1, Math.round(manual.w * natural.sw)),
          sh: Math.max(1, Math.round(manual.h * natural.sh)),
        }
      : detectDocumentRect(img);
  const W = crop.sw;
  const photoH = crop.sh;
  if (!W || !photoH) throw new Error('صورة الفاتورة غير صالحة.');
  const s = W / 960;

  const probe = document.createElement('canvas').getContext('2d');
  if (!probe) throw new Error('تعذر تجهيز صورة المشاركة.');
  const bandHeight = drawClosingBand(probe, {
    top: 0,
    width: W,
    s,
    repName: String(input.repName || '').trim(),
    date: input.date,
    clientName: String(input.clientName || '').trim(),
    vehicleType: String(input.vehicleType || '').trim(),
  });

  const showStrip = Boolean(input.analysis) || Boolean(input.factoryAnalysis);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = photoH + bandHeight + (showStrip ? W * 0.228 : 0);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('تعذر تجهيز صورة المشاركة.');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  // The invoice itself, at the photo's own pixels: no stretch, no rotation.
  ctx.drawImage(img, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, W, photoH);

  drawClosingBand(ctx, {
    top: photoH,
    width: W,
    s,
    repName: String(input.repName || '').trim(),
    date: input.date,
    clientName: String(input.clientName || '').trim(),
    vehicleType: String(input.vehicleType || '').trim(),
  });

  if (showStrip) {
    drawClosingStrip(ctx, {
      top: photoH + bandHeight,
      width: W,
      s,
      analysis: input.analysis,
      factoryAnalysis: input.factoryAnalysis,
    });
  }

  return canvas.toDataURL('image/jpeg', 0.92);
}

/** No invoice photo: the same band and strip on a card of their own. */
export async function buildClosingCardOnlyDataUrl(
  input: Omit<ClosingShareImageInput, 'photoDataUrl'>
): Promise<string> {
  try {
    await document.fonts.ready;
  } catch {
    // Ignore.
  }

  const W = 1080;
  const s = W / 960;
  const pad = 34 * s;
  const probe = document.createElement('canvas').getContext('2d');
  if (!probe) throw new Error('تعذر تجهيز صورة المشاركة.');

  const bandHeight = drawClosingBand(probe, {
    top: 0,
    width: W - pad * 2,
    s,
    repName: String(input.repName || '').trim(),
    date: input.date,
    clientName: String(input.clientName || '').trim(),
    vehicleType: String(input.vehicleType || '').trim(),
  });

  const stripHeight = (W - pad * 2) * 0.228;
  const titleHeight = 150 * s;
  const height = titleHeight + bandHeight + stripHeight + 40 * s;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('تعذر تجهيز صورة المشاركة.');

  ctx.fillStyle = '#e5e7eb';
  ctx.fillRect(0, 0, W, height);
  drawRoundedRect(ctx, 18, 18, W - 36, height - 36, 30);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#881337';
  ctx.stroke();

  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#1f2937';
  ctx.font = `800 ${48 * s}px 'Cairo', 'Segoe UI', Tahoma, sans-serif`;
  ctx.fillText('تقفيل اليوم', W / 2, titleHeight * 0.72);

  ctx.save();
  ctx.translate(pad, titleHeight);
  drawClosingBand(ctx, {
    top: 0,
    width: W - pad * 2,
    s,
    repName: String(input.repName || '').trim(),
    date: input.date,
    clientName: String(input.clientName || '').trim(),
    vehicleType: String(input.vehicleType || '').trim(),
  });
  drawClosingStrip(ctx, {
    top: bandHeight,
    width: W - pad * 2,
    s,
    analysis: input.analysis,
    factoryAnalysis: input.factoryAnalysis,
  });
  ctx.restore();

  return canvas.toDataURL('image/jpeg', 0.92);
}
