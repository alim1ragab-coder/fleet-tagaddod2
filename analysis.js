/**
 * analysis.js — وحدة تحليل عينات الزيت ومشاركة الصور (Canvas Share)
 * TAGADDOD Fleet Operations
 */
(function (window) {
  'use strict';

  const DEFAULT_VEHICLE_TYPES = ['جامبو', 'فنطاس', 'ربع نقل', 'اخرى'];

  function normalizeClientKey(val) {
    return String(val || '').trim().toLowerCase().replace(/\s+/g, ' ');
  }

  function formatAnalysisMetricsText(data) {
    const qty = Number(data.quantityKg) || 0;
    const wPct = Number(data.waterPct) || 0;
    const sPct = Number(data.solidsPct) || 0;
    const oPct = Number(data.oilPct) || 0;
    const deductW = Number(data.deductWaterPct) || 0;
    const deductS = Number(data.deductSolidsPct) || 0;
    const deductTotal = Number(data.totalDeductionPct) || 0;
    const netQty = Number(data.netQtyKg) || 0;
    const lossQty = Math.max(0, qty - netQty);
    const price = Number(data.pricePerKg) || 0;
    const finalPrice = Number(data.finalPricePerKg) || 0;
    const hasAcids = data.acidsPct !== null && data.acidsPct !== undefined && data.acidsPct !== '' && !Number.isNaN(Number(data.acidsPct));
    const acidsPct = hasAcids ? Number(data.acidsPct) : null;

    return [
      `تحليل عينة زيت — ${data.client || '-'}`,
      data.vehicle ? `نوع العربية: ${data.vehicle}` : '',
      `التاريخ: ${data.date || '-'}`,
      `الكمية: ${qty.toFixed(0)} كجم`,
      `المياه: ${wPct.toFixed(1)}%${deductW > 0 ? ` (خصم ${deductW.toFixed(1)}%)` : ''}`,
      `الشوائب: ${sPct.toFixed(1)}%${deductS > 0 ? ` (خصم ${deductS.toFixed(1)}%)` : ''}`,
      `الزيت الصافي بالعينة: ${oPct.toFixed(1)}%`,
      hasAcids ? `الأحماض: ${acidsPct.toFixed(1)}%` : '',
      `إجمالي الخصم: ${deductTotal.toFixed(1)}%`,
      `الكمية الصافية: ${netQty.toFixed(0)} كجم${lossQty > 0 ? ` (المخصوم: ${lossQty.toFixed(0)} كجم)` : ''}`,
      price > 0
        ? `السعر الأصلي: ${price.toFixed(2)} ج.م | النهائي: ${finalPrice.toFixed(2)} ج.م`
        : '',
    ]
      .filter(Boolean)
      .join('\n');
  }

  function loadLogoImage(src) {
    return new Promise(function (resolve) {
      if (!src) {
        resolve(null);
        return;
      }
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = function () { resolve(img); };
      img.onerror = function () { resolve(null); };
      img.src = src;
    });
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  async function canvasToBlob(canvas) {
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (blob) {
        if (blob) resolve(blob);
        else reject(new Error('تعذر توليد صورة التقرير.'));
      }, 'image/png');
    });
  }

  async function shareOrDownloadCanvas(canvas, filename, title, text) {
    const blob = await canvasToBlob(canvas);
    const file = new File([blob], filename, { type: 'image/png' });

    if (navigator.share) {
      try {
        if (!navigator.canShare || navigator.canShare({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: title,
            text: text,
          });
          return 'shared';
        }
      } catch (err) {
        if (err && err.name === 'AbortError') return 'cancelled';
      }
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 3000);
    return 'downloaded';
  }

  async function generateAndShareAnalysisImage(params) {
    const H = window.TagaddodApp;
    const width = 900;
    const hasPrice = Number(params.price || 0) > 0;
    const hasAcids = params.acids !== null && params.acids !== undefined && params.acids !== '' && !Number.isNaN(Number(params.acids));
    const acidsRowOffset = hasAcids ? 64 : 0;
    const height = (hasPrice ? 1240 : 1080) + acidsRowOffset;

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('المتصفح لا يدعم إنشاء الصور.');

    ctx.fillStyle = '#F7F5F2';
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = '#FFFFFF';
    drawRoundedRect(ctx, 36, 36, width - 72, height - 72, 24);
    ctx.fill();
    ctx.strokeStyle = '#E5DDD5';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#6b102e';
    drawRoundedRect(ctx, 36, 36, width - 72, 148, 24);
    ctx.fill();
    ctx.fillRect(36, 140, width - 72, 44);

    ctx.fillStyle = '#F59E0B';
    ctx.fillRect(36, 180, width - 72, 5);

    const logo = await loadLogoImage(params.logoUrl);
    if (logo) {
      ctx.save();
      drawRoundedRect(ctx, width - 156, 56, 92, 92, 18);
      ctx.clip();
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(width - 156, 56, 92, 92);
      ctx.drawImage(logo, width - 150, 62, 80, 80);
      ctx.restore();
    }

    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 34px Cairo, Segoe UI, sans-serif';
    ctx.fillText('تقرير تحليل عينة زيت', width - (logo ? 178 : 72), 104);

    ctx.fillStyle = '#FDE68A';
    ctx.font = '600 20px Cairo, Segoe UI, sans-serif';
    ctx.fillText('مشغلي الحركة · TAGADDOD', width - (logo ? 178 : 72), 144);

    let y = 240;

    ctx.fillStyle = '#FAF8F5';
    drawRoundedRect(ctx, 64, y, width - 128, 130, 16);
    ctx.fill();
    ctx.strokeStyle = '#E5DDD5';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#6B625C';
    ctx.font = '600 20px Cairo, Segoe UI, sans-serif';
    ctx.fillText('اسم العميل', width - 92, y + 40);
    ctx.fillStyle = '#1E1A18';
    ctx.font = 'bold 28px Cairo, Segoe UI, sans-serif';
    ctx.fillText(params.client || '-', width - 92, y + 82);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#6B625C';
    ctx.font = '600 18px Cairo, Segoe UI, sans-serif';
    ctx.fillText('التاريخ: ' + H.formatShareDate(params.date), 92, y + 40);
    if (params.vehicle) {
      ctx.fillText('العربية: ' + params.vehicle, 92, y + 76);
    }
    if (params.repName) {
      ctx.fillText('المندوب: ' + params.repName, 92, y + 110);
    }

    y += 160;

    const total = Number(params.total) || 0;
    const water = Number(params.water) || 0;
    const solids = Number(params.solids) || 0;
    const oil = Math.max(0, total - water - solids);
    const oilPct = total > 0 ? (oil / total) * 100 : 0;
    const waterPct = total > 0 ? (water / total) * 100 : 0;
    const solidsPct = total > 0 ? (solids / total) * 100 : 0;
    const deductW = waterPct > 3 ? (waterPct - 3) * 10 : 0;
    const deductS = solidsPct > 2 ? (solidsPct - 2) * 10 : 0;
    const totalDeduct = deductW + deductS;

    const boxW = (width - 128 - 32) / 3;
    const kpis = [
      {
        label: 'نسبة الزيت',
        val: oilPct.toFixed(1) + '%',
        sub: oil.toFixed(1) + ' جم من ' + total.toFixed(1),
        color: '#047857',
        bg: '#ECFDF5',
        border: '#A7F3D0',
      },
      {
        label: 'نسبة المياه (المسموح 3%)',
        val: waterPct.toFixed(1) + '%',
        sub: deductW > 0 ? 'خصم ' + deductW.toFixed(1) + '%' : 'ضمن المسموح',
        color: '#1D4ED8',
        bg: '#EFF6FF',
        border: '#BFDBFE',
      },
      {
        label: 'نسبة الشوائب (المسموح 2%)',
        val: solidsPct.toFixed(1) + '%',
        sub: deductS > 0 ? 'خصم ' + deductS.toFixed(1) + '%' : 'ضمن المسموح',
        color: '#B45309',
        bg: '#FFFBEB',
        border: '#FDE68A',
      },
    ];

    kpis.forEach(function (kpi, i) {
      const bx = width - 64 - boxW - i * (boxW + 16);
      ctx.fillStyle = kpi.bg;
      drawRoundedRect(ctx, bx, y, boxW, 140, 16);
      ctx.fill();
      ctx.strokeStyle = kpi.border;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.fillStyle = '#4B443E';
      ctx.font = '600 17px Cairo, Segoe UI, sans-serif';
      ctx.fillText(kpi.label, bx + boxW / 2, y + 36);

      ctx.fillStyle = kpi.color;
      ctx.font = 'bold 36px JetBrains Mono, Cairo, sans-serif';
      ctx.fillText(kpi.val, bx + boxW / 2, y + 84);

      ctx.fillStyle = '#5E554F';
      ctx.font = '600 16px Cairo, Segoe UI, sans-serif';
      ctx.fillText(kpi.sub, bx + boxW / 2, y + 118);
    });

    y += 170;

    if (hasAcids) {
      ctx.fillStyle = '#FAF5FF';
      drawRoundedRect(ctx, 64, y, width - 128, 48, 14);
      ctx.fill();
      ctx.strokeStyle = '#C084FC';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.textAlign = 'right';
      ctx.fillStyle = '#6B21A8';
      ctx.font = 'bold 20px Cairo, sans-serif';
      ctx.fillText('نسبة الأحماض المسجلة بالعينة', width - 92, y + 31);

      ctx.textAlign = 'left';
      ctx.fillStyle = '#581C87';
      ctx.font = 'bold 22px JetBrains Mono, Cairo, sans-serif';
      ctx.fillText(Number(params.acids).toFixed(1) + '%', 92, y + 31);

      y += 64;
    }

    const cleanRatio = Math.max(0, 1 - totalDeduct / 100);
    const qty = Number(params.qty) || 0;
    const netQty = Math.round(qty * cleanRatio);
    const lossQty = Math.max(0, Math.round(qty) - netQty);

    ctx.fillStyle = '#FDF2F6';
    drawRoundedRect(ctx, 64, y, width - 128, 220, 18);
    ctx.fill();
    ctx.strokeStyle = '#6b102e';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'right';
    ctx.fillStyle = '#6b102e';
    ctx.font = 'bold 24px Cairo, Segoe UI, sans-serif';
    ctx.fillText('حساب الكمية الصافية والخصم', width - 92, y + 46);

    const rows = [
      ['الكمية المستلمة الكلية', qty > 0 ? qty.toFixed(0) + ' كجم' : '-'],
      ['إجمالي نسبة الخصم (مياه + شوائب)', totalDeduct.toFixed(1) + '%'],
      ['الكمية المخصومة', qty > 0 ? lossQty.toFixed(0) + ' كجم' : '-'],
      ['الكمية الصافية المعتمدة', qty > 0 ? netQty.toFixed(0) + ' كجم' : '-'],
    ];

    rows.forEach(function (pair, idx) {
      const ry = y + 90 + idx * 36;
      ctx.textAlign = 'right';
      ctx.fillStyle = idx === 3 ? '#047857' : '#3E3630';
      ctx.font = idx === 3 ? 'bold 22px Cairo, sans-serif' : '600 20px Cairo, sans-serif';
      ctx.fillText(pair[0], width - 92, ry);

      ctx.textAlign = 'left';
      ctx.fillStyle = idx === 3 ? '#047857' : idx === 1 && totalDeduct > 0 ? '#B91C1C' : '#1E1A18';
      ctx.font = 'bold 22px JetBrains Mono, Cairo, sans-serif';
      ctx.fillText(pair[1], 92, ry);
    });

    y += 248;

    if (hasPrice) {
      const price = Number(params.price) || 0;
      const finalPrice = price * cleanRatio;
      const origTotalMoney = qty * price;
      const netTotalMoney = netQty * price;

      ctx.fillStyle = '#FAF8F5';
      drawRoundedRect(ctx, 64, y, width - 128, 172, 18);
      ctx.fill();
      ctx.strokeStyle = '#D97706';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.textAlign = 'right';
      ctx.fillStyle = '#B45309';
      ctx.font = 'bold 22px Cairo, sans-serif';
      ctx.fillText('التقييم المالي بعد الخصم', width - 92, y + 42);

      const priceRows = [
        [
          'سعر الكيلو الأصلي / بعد الخصم',
          price.toFixed(2) + ' ج.م  ->  ' + finalPrice.toFixed(2) + ' ج.م',
        ],
        [
          'إجمالي القيمة قبل / بعد الخصم',
          origTotalMoney.toFixed(0) + ' ج.م  ->  ' + netTotalMoney.toFixed(0) + ' ج.م',
        ],
      ];
      priceRows.forEach(function (pair, idx) {
        const ry = y + 92 + idx * 42;
        ctx.textAlign = 'right';
        ctx.fillStyle = '#3E3630';
        ctx.font = '600 19px Cairo, sans-serif';
        ctx.fillText(pair[0], width - 92, ry);

        ctx.textAlign = 'left';
        ctx.fillStyle = '#1E1A18';
        ctx.font = 'bold 20px JetBrains Mono, Cairo, sans-serif';
        ctx.fillText(pair[1], 92, ry);
      });
      y += 196;
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = '#7A6F67';
    ctx.font = '600 16px Cairo, sans-serif';
    ctx.fillText('تم إنشاء التقرير بواسطة تطبيق مشغلي الحركة · TAGADDOD', width / 2, height - 62);

    const filename = 'تحليل_' + (params.client || 'عينة').replace(/[^\u0600-\u06FFa-zA-Z0-9]/g, '_') + '_' + params.date + '.png';
    return shareOrDownloadCanvas(
      canvas,
      filename,
      'تحليل عينة زيت — ' + params.client,
      'تحليل عينة ' + params.client + ' بتاريخ ' + H.formatShareDate(params.date)
    );
  }

  async function generateAndShareSettlementImage(params) {
    const H = window.TagaddodApp;
    const width = 900;
    const rows = params.expenses.length;
    const height = Math.max(920, 620 + rows * 52 + (params.notes ? 80 : 0));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('المتصفح لا يدعم إنشاء الصور.');

    ctx.fillStyle = '#F7F5F2';
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = '#FFFFFF';
    drawRoundedRect(ctx, 36, 36, width - 72, height - 72, 24);
    ctx.fill();
    ctx.strokeStyle = '#E5DDD5';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#6b102e';
    drawRoundedRect(ctx, 36, 36, width - 72, 148, 24);
    ctx.fill();
    ctx.fillRect(36, 140, width - 72, 44);
    ctx.fillStyle = '#F59E0B';
    ctx.fillRect(36, 180, width - 72, 5);

    const logo = await loadLogoImage(params.logoUrl);
    if (logo) {
      ctx.save();
      drawRoundedRect(ctx, width - 156, 56, 92, 92, 18);
      ctx.clip();
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(width - 156, 56, 92, 92);
      ctx.drawImage(logo, width - 150, 62, 80, 80);
      ctx.restore();
    }

    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 34px Cairo, sans-serif';
    ctx.fillText('تسوية عهدة يومية', width - (logo ? 178 : 72), 104);
    ctx.fillStyle = '#FDE68A';
    ctx.font = '600 20px Cairo, sans-serif';
    ctx.fillText('مشغلي الحركة · TAGADDOD', width - (logo ? 178 : 72), 144);

    let y = 228;

    ctx.fillStyle = '#FAF8F5';
    drawRoundedRect(ctx, 64, y, width - 128, 108, 16);
    ctx.fill();
    ctx.strokeStyle = '#E5DDD5';
    ctx.stroke();

    ctx.textAlign = 'right';
    ctx.fillStyle = '#6B625C';
    ctx.font = '600 18px Cairo, sans-serif';
    ctx.fillText('المندوب', width - 92, y + 36);
    ctx.fillStyle = '#1E1A18';
    ctx.font = 'bold 26px Cairo, sans-serif';
    ctx.fillText(params.repName || '-', width - 92, y + 78);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#6B625C';
    ctx.font = '600 18px Cairo, sans-serif';
    ctx.fillText('التاريخ: ' + H.formatShareDate(params.date), 92, y + 58);

    y += 136;

    const totalAvailable = params.priorBalance + params.receivedToday;
    const summaryCards = [
      { label: 'رصيد سابق', val: H.formatMoney(params.priorBalance) },
      { label: 'مستلم اليوم', val: H.formatMoney(params.receivedToday) },
      { label: 'إجمالي العهدة', val: H.formatMoney(totalAvailable) },
    ];
    const cw = (width - 128 - 32) / 3;
    summaryCards.forEach(function (card, idx) {
      const cx = width - 64 - cw - idx * (cw + 16);
      ctx.fillStyle = '#FDF2F6';
      drawRoundedRect(ctx, cx, y, cw, 96, 14);
      ctx.fill();
      ctx.strokeStyle = '#E5DDD5';
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.fillStyle = '#6b102e';
      ctx.font = '600 17px Cairo, sans-serif';
      ctx.fillText(card.label, cx + cw / 2, y + 34);
      ctx.fillStyle = '#1E1A18';
      ctx.font = 'bold 22px JetBrains Mono, Cairo, sans-serif';
      ctx.fillText(card.val, cx + cw / 2, y + 72);
    });

    y += 126;

    ctx.textAlign = 'right';
    ctx.fillStyle = '#1E1A18';
    ctx.font = 'bold 22px Cairo, sans-serif';
    ctx.fillText('تفاصيل المصروفات', width - 64, y);
    y += 18;

    ctx.fillStyle = '#FAF8F5';
    drawRoundedRect(ctx, 64, y, width - 128, Math.max(70, rows * 48 + 20), 14);
    ctx.fill();
    ctx.strokeStyle = '#E5DDD5';
    ctx.stroke();

    if (rows === 0) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#7A6F67';
      ctx.font = '600 18px Cairo, sans-serif';
      ctx.fillText('لا توجد مصروفات مسجلة', width / 2, y + 44);
      y += 88;
    } else {
      params.expenses.forEach(function (exp, idx) {
        const ey = y + 40 + idx * 48;
        ctx.textAlign = 'right';
        ctx.fillStyle = '#1E1A18';
        ctx.font = '600 19px Cairo, sans-serif';
        ctx.fillText((idx + 1) + '. ' + (exp.label || 'مصروف'), width - 92, ey);

        ctx.textAlign = 'left';
        ctx.fillStyle = '#6b102e';
        ctx.font = 'bold 20px JetBrains Mono, Cairo, sans-serif';
        ctx.fillText(H.formatMoney(exp.amount), 92, ey);
      });
      y += rows * 48 + 38;
    }

    const totalExpenses = params.expenses.reduce(function (s, e) { return s + (Number(e.amount) || 0); }, 0);
    const totalSpent = totalExpenses + params.gratuityAmount;
    const netRemaining = totalAvailable - totalSpent;

    ctx.fillStyle = netRemaining >= 0 ? '#ECFDF5' : '#FEF2F2';
    drawRoundedRect(ctx, 64, y, width - 128, 128, 16);
    ctx.fill();
    ctx.strokeStyle = netRemaining >= 0 ? '#A7F3D0' : '#FECACA';
    ctx.stroke();

    ctx.textAlign = 'right';
    ctx.fillStyle = '#3E3630';
    ctx.font = '600 20px Cairo, sans-serif';
    ctx.fillText('إجمالي المنصرف (شامل الإكرامية ' + H.formatMoney(params.gratuityAmount) + ')', width - 92, y + 44);
    ctx.textAlign = 'left';
    ctx.font = 'bold 22px JetBrains Mono, Cairo, sans-serif';
    ctx.fillText(H.formatMoney(totalSpent), 92, y + 44);

    ctx.textAlign = 'right';
    ctx.fillStyle = netRemaining >= 0 ? '#047857' : '#B91C1C';
    ctx.font = 'bold 26px Cairo, sans-serif';
    ctx.fillText(netRemaining >= 0 ? 'المتبقي بالصندوق' : 'العجز / المستحق للمندوب', width - 92, y + 96);
    ctx.textAlign = 'left';
    ctx.font = 'bold 28px JetBrains Mono, Cairo, sans-serif';
    ctx.fillText(H.formatMoney(Math.abs(netRemaining)), 92, y + 96);

    y += 148;
    if (params.notes) {
      ctx.textAlign = 'right';
      ctx.fillStyle = '#5E554F';
      ctx.font = '600 18px Cairo, sans-serif';
      ctx.fillText('ملاحظات: ' + params.notes, width - 64, y);
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = '#7A6F67';
    ctx.font = '600 16px Cairo, sans-serif';
    ctx.fillText('مشغلي الحركة · TAGADDOD', width / 2, height - 62);

    const filename = 'تسوية_' + (params.repName || 'مندوب').replace(/[^\u0600-\u06FFa-zA-Z0-9]/g, '_') + '_' + params.date + '.png';
    return shareOrDownloadCanvas(
      canvas,
      filename,
      'تسوية عهدة يومية — ' + params.repName,
      'تسوية عهدة ' + params.repName + ' بتاريخ ' + H.formatShareDate(params.date)
    );
  }

  // حالة نموذج التحليل (محتفظ بها بين الانتقالات)
  const local = {
    date: '',
    client: '',
    vehicle: '',
    total: '',
    water: '',
    solids: '',
    acids: '',
    qty: '',
    price: '',
    lastSaved: null,
    sharing: false,
    gpsPrompt: null, // { clientName, step: 'ask'|'manual', manualUrl: '', busy: false }
  };

  function ensureDefaults() {
    const H = window.TagaddodApp;
    if (!local.date && H) {
      local.date = H.getTodayDateString();
    }
  }

  function computeMetrics() {
    const total = parseFloat(local.total) || 0;
    const water = parseFloat(local.water) || 0;
    const solids = parseFloat(local.solids) || 0;
    const acidsRaw = String(local.acids == null ? '' : local.acids).trim();
    const acids = acidsRaw !== '' ? parseFloat(acidsRaw) : null;
    const hasAcids = acids !== null && !Number.isNaN(acids) && acids >= 0;
    const qty = parseFloat(local.qty) || 0;
    const price = parseFloat(local.price) || 0;

    if (total <= 0) {
      return {
        valid: false,
        reason: '',
        total: total, water: water, solids: solids, oil: 0,
        acids: hasAcids ? acids : null, hasAcids: hasAcids,
        waterPct: 0, solidsPct: 0, oilPct: 0,
        deductWaterPct: 0, deductSolidsPct: 0, totalDeductionPct: 0,
        cleanRatio: 1, qty: qty, netQty: 0, lossQty: 0,
        price: price, finalPrice: 0, origTotalMoney: 0, netTotalMoney: 0,
      };
    }
    if (water < 0 || solids < 0 || water + solids > total) {
      return {
        valid: false,
        reason: 'مجموع المياه والشوائب أكبر من وزن العينة الكلي!',
        total: total, water: water, solids: solids, oil: 0,
        acids: hasAcids ? acids : null, hasAcids: hasAcids,
        waterPct: 0, solidsPct: 0, oilPct: 0,
        deductWaterPct: 0, deductSolidsPct: 0, totalDeductionPct: 0,
        cleanRatio: 1, qty: qty, netQty: 0, lossQty: 0,
        price: price, finalPrice: 0, origTotalMoney: 0, netTotalMoney: 0,
      };
    }

    const oil = Math.max(0, total - water - solids);
    const waterPct = (water / total) * 100;
    const solidsPct = (solids / total) * 100;
    const oilPct = (oil / total) * 100;
    const deductWaterPct = waterPct > 3 ? (waterPct - 3) * 10 : 0;
    const deductSolidsPct = solidsPct > 2 ? (solidsPct - 2) * 10 : 0;
    const totalDeductionPct = deductWaterPct + deductSolidsPct;
    const cleanRatio = Math.max(0, 1 - totalDeductionPct / 100);
    const netQty = Math.round(qty * cleanRatio);
    const lossQty = Math.max(0, Math.round(qty) - netQty);
    const finalPrice = price * cleanRatio;
    const origTotalMoney = qty * price;
    const netTotalMoney = netQty * price;

    return {
      valid: true,
      reason: '',
      total: total, water: water, solids: solids, oil: oil,
      acids: hasAcids ? acids : null, hasAcids: hasAcids,
      waterPct: waterPct, solidsPct: solidsPct, oilPct: oilPct,
      deductWaterPct: deductWaterPct, deductSolidsPct: deductSolidsPct,
      totalDeductionPct: totalDeductionPct, cleanRatio: cleanRatio,
      qty: qty, netQty: netQty, lossQty: lossQty,
      price: price, finalPrice: finalPrice,
      origTotalMoney: origTotalMoney, netTotalMoney: netTotalMoney,
    };
  }

  function renderMetricsHtml(m) {
    const H = window.TagaddodApp;
    const icons = H.icons;

    if (!m.valid && m.reason) {
      return (
        '<div class="p-4 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-300 dark:border-red-800 text-red-700 dark:text-red-300 text-sm font-bold flex items-center gap-2">' +
          '<span class="w-4 h-4 shrink-0 inline-flex">' + icons.alertTriangle('w-4 h-4') + '</span>' +
          '<span>' + H.esc(m.reason) + '</span>' +
        '</div>'
      );
    }

    if (!m.valid) return '';

    return (
      '<section class="bg-[#EDF2F7] dark:bg-[#0D0A0B] border-2 border-[#6b102e]/60 dark:border-amber-500/70 rounded-2xl p-2.5 sm:p-5 space-y-3.5 sm:space-y-4">' +
        '<div class="bg-white dark:bg-[#161214] border-2 border-[#6b102e]/30 dark:border-[#3A3035] rounded-2xl p-3 sm:p-4 flex items-center justify-between gap-2">' +
          '<h2 class="text-base font-extrabold text-[#1E1A18] dark:text-[#F5F2F0] inline-flex items-center gap-2">' +
            icons.calculator('w-4 h-4 text-[#6b102e] dark:text-amber-400') +
            '<span>نتائج التحليل والخصم</span>' +
          '</h2>' +
          '<span class="text-xs font-extrabold px-2.5 py-1 rounded-lg bg-[#FDF2F6] dark:bg-[#2C141E] text-[#6b102e] dark:text-amber-300 border border-[#6b102e]/30 font-mono-tabular">' +
            'إجمالي الخصم: ' + m.totalDeductionPct.toFixed(1) + '%' +
          '</span>' +
        '</div>' +

        '<div class="grid grid-cols-1 sm:grid-cols-3 gap-3">' +
          '<div class="rounded-xl p-3.5 sm:p-4 bg-emerald-50/70 dark:bg-emerald-950/20 border-2 border-emerald-500/70 dark:border-emerald-700 text-center">' +
            '<p class="text-xs text-emerald-700 dark:text-emerald-300 font-semibold">نسبة الزيت الصافي بالعينة</p>' +
            '<p class="text-2xl font-extrabold font-mono-tabular text-emerald-800 dark:text-emerald-200 mt-1">' +
              m.oilPct.toFixed(1) + '%' +
            '</p>' +
            '<p class="text-xs text-emerald-700/80 dark:text-emerald-300/80 font-mono-tabular mt-0.5">' +
              m.oil.toFixed(1) + ' جم من ' + m.total.toFixed(1) + ' جم' +
            '</p>' +
          '</div>' +

          '<div class="rounded-xl p-3.5 sm:p-4 bg-blue-50/70 dark:bg-blue-950/20 border-2 border-blue-500/70 dark:border-blue-700 text-center">' +
            '<p class="text-xs text-blue-700 dark:text-blue-300 font-semibold">نسبة المياه (المسموح 3%)</p>' +
            '<p class="text-2xl font-extrabold font-mono-tabular text-blue-800 dark:text-blue-200 mt-1">' +
              m.waterPct.toFixed(1) + '%' +
            '</p>' +
            '<p class="text-xs text-blue-700/80 dark:text-blue-300/80 mt-0.5 font-mono-tabular">' +
              (m.deductWaterPct > 0 ? 'خصم ' + m.deductWaterPct.toFixed(1) + '%' : 'ضمن الحد المسموح') +
            '</p>' +
          '</div>' +

          '<div class="rounded-xl p-3.5 sm:p-4 bg-amber-50/70 dark:bg-amber-950/20 border-2 border-amber-500/70 dark:border-amber-700 text-center">' +
            '<p class="text-xs text-amber-800 dark:text-amber-300 font-semibold">نسبة الشوائب (المسموح 2%)</p>' +
            '<p class="text-2xl font-extrabold font-mono-tabular text-amber-900 dark:text-amber-200 mt-1">' +
              m.solidsPct.toFixed(1) + '%' +
            '</p>' +
            '<p class="text-xs text-amber-800/80 dark:text-amber-300/80 mt-0.5 font-mono-tabular">' +
              (m.deductSolidsPct > 0 ? 'خصم ' + m.deductSolidsPct.toFixed(1) + '%' : 'ضمن الحد المسموح') +
            '</p>' +
          '</div>' +
        '</div>' +

        '<div class="rounded-xl px-4 py-2.5 bg-white dark:bg-[#161214] border-2 ' + (m.hasAcids ? 'border-purple-500 dark:border-purple-400' : 'border-red-400 dark:border-red-700') + ' flex items-center justify-between gap-2 text-sm">' +
          '<span class="font-bold ' + (m.hasAcids ? 'text-purple-800 dark:text-purple-300' : 'text-red-700 dark:text-red-300') + '">نسبة الأحماض المسجلة</span>' +
          (m.hasAcids
            ? '<strong class="text-base font-extrabold font-mono-tabular text-purple-800 dark:text-purple-300">' + m.acids.toFixed(1) + '%</strong>'
            : '<span class="text-xs font-extrabold text-red-600 dark:text-red-400">مطلوب إدخال الأحماض *</span>') +
        '</div>' +

        (m.qty > 0
          ? '<div class="rounded-xl p-4 bg-[#FDF2F6] dark:bg-[#2C141E]/50 border-2 border-[#6b102e]/50 grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">' +
              '<div>' +
                '<span class="block text-[11px] text-[#5E554F] dark:text-[#A89E96]">الكمية الكلية</span>' +
                '<strong class="text-base font-mono-tabular">' + m.qty.toFixed(0) + ' كجم</strong>' +
              '</div>' +
              '<div>' +
                '<span class="block text-[11px] text-[#5E554F] dark:text-[#A89E96]">إجمالي الخصم</span>' +
                '<strong class="text-base font-mono-tabular text-red-600 dark:text-red-400">' + m.totalDeductionPct.toFixed(1) + '%</strong>' +
              '</div>' +
              '<div>' +
                '<span class="block text-[11px] text-[#5E554F] dark:text-[#A89E96]">الكمية المخصومة</span>' +
                '<strong class="text-base font-mono-tabular text-amber-700 dark:text-amber-400">' + m.lossQty.toFixed(0) + ' كجم</strong>' +
              '</div>' +
              '<div>' +
                '<span class="block text-[11px] text-[#5E554F] dark:text-[#A89E96]">الكمية الصافية</span>' +
                '<strong class="text-base font-mono-tabular text-emerald-700 dark:text-emerald-400">' + m.netQty.toFixed(0) + ' كجم</strong>' +
              '</div>' +
            '</div>'
          : '') +

        (m.price > 0
          ? '<div class="rounded-xl p-4 bg-[#FAF8F5] dark:bg-[#1E191B] border-2 border-amber-500/60 dark:border-amber-600 grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">' +
              '<div class="flex items-center justify-between">' +
                '<span class="text-[#5E554F] dark:text-[#A89E96]">السعر الأصلي / بعد الخصم:</span>' +
                '<strong class="font-mono-tabular">' + m.price.toFixed(2) + ' -> ' + m.finalPrice.toFixed(2) + ' ج.م</strong>' +
              '</div>' +
              (m.qty > 0
                ? '<div class="flex items-center justify-between">' +
                    '<span class="text-[#5E554F] dark:text-[#A89E96]">القيمة الصافية:</span>' +
                    '<strong class="font-mono-tabular text-emerald-700 dark:text-emerald-400">' + m.netTotalMoney.toFixed(0) + ' ج.م</strong>' +
                  '</div>'
                : '') +
            '</div>'
          : '') +
      '</section>'
    );
  }

  function renderVehicleQuickPicks() {
    const H = window.TagaddodApp;
    return DEFAULT_VEHICLE_TYPES.map(function (v) {
      const selected = local.vehicle.trim() === v;
      return (
        '<button type="button" data-action="analysis-pick-vehicle" data-val="' + H.escAttr(v) + '" ' +
          'class="px-3 py-1.5 rounded-xl text-xs font-extrabold border-2 transition-colors ' +
          (selected
            ? 'bg-[#6b102e] text-white border-[#6b102e]'
            : 'bg-[#FAF8F5] dark:bg-[#1E191B] text-[#3E3630] dark:text-[#D5CEC8] border-[#C8BFB6] dark:border-[#3A3035] hover:border-[#6b102e]') +
        '">' + H.esc(v) + '</button>'
      );
    }).join('');
  }

  function renderSavedSection() {
    const H = window.TagaddodApp;
    const icons = H.icons;
    if (!local.lastSaved) return '';
    return (
      '<section class="bg-white dark:bg-[#161214] border-2 border-emerald-600 dark:border-emerald-500 rounded-2xl p-4 sm:p-5 space-y-4">' +
        '<div class="flex flex-wrap items-center justify-between gap-2">' +
          '<div>' +
            '<h2 class="text-base font-extrabold text-[#1E1A18] dark:text-[#F5F2F0] inline-flex items-center gap-2">' +
              icons.image('w-4 h-4 text-[#6b102e] dark:text-amber-400') +
              '<span>تقرير التحليل جاهز للمشاركة</span>' +
            '</h2>' +
            '<p class="text-xs text-[#6B625C] dark:text-[#A89E96] mt-0.5">' +
              'يمكنك مشاركة التقرير كصورة فاخرة عبر واتساب أو نسخه كنص.' +
            '</p>' +
          '</div>' +
          '<div class="flex flex-wrap items-center gap-2">' +
            '<button type="button" data-action="analysis-share-image" ' + (local.sharing ? 'disabled ' : '') +
              'class="px-4 py-2 text-xs font-bold text-white bg-[#6b102e] hover:bg-[#881337] disabled:opacity-50 rounded-xl inline-flex items-center gap-1.5">' +
              icons.share('w-3.5 h-3.5') +
              '<span>' + (local.sharing ? 'جاري التجهيز...' : 'مشاركة صورة التقرير') + '</span>' +
            '</button>' +
            '<button type="button" data-action="analysis-copy-text" ' +
              'class="px-4 py-2 text-xs font-bold border border-[#DDD4CA] dark:border-[#3A3035] hover:bg-[#FAF8F5] dark:hover:bg-[#1E191B] rounded-xl inline-flex items-center gap-1.5">' +
              icons.copy('w-3.5 h-3.5') +
              '<span>نسخ النص</span>' +
            '</button>' +
          '</div>' +
        '</div>' +
        '<pre class="p-3.5 rounded-xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#EFEAE3] dark:border-[#261F23] text-xs font-mono-tabular whitespace-pre-wrap leading-relaxed">' +
          H.esc(formatAnalysisMetricsText(local.lastSaved)) +
        '</pre>' +
      '</section>'
    );
  }

  function renderGpsModal() {
    const H = window.TagaddodApp;
    const icons = H.icons;
    const p = local.gpsPrompt;
    if (!p) return '';

    return (
      '<div class="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">' +
        '<div role="dialog" aria-modal="true" class="w-full max-w-md bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] rounded-2xl p-5 shadow-xl space-y-4">' +
          '<div class="flex items-start justify-between gap-2">' +
            '<div class="flex items-center gap-2.5">' +
              '<div class="p-2 rounded-xl bg-[#FDF2F6] dark:bg-[#2C141E] text-[#6b102e] dark:text-amber-400">' +
                icons.mapPin('w-5 h-5') +
              '</div>' +
              '<div>' +
                '<h3 class="text-sm font-bold">هل تريد حفظ موقع العميل الآن؟</h3>' +
                '<p class="text-xs text-[#6B625C] dark:text-[#A89E96] mt-0.5">' +
                  'العميل «' + H.esc(p.clientName) + '» ليس له موقع GPS مسجل.' +
                '</p>' +
              '</div>' +
            '</div>' +
            '<button type="button" data-action="analysis-gps-close" class="p-1 text-[#7A6F67] hover:text-[#1E1A18] dark:hover:text-white">' +
              icons.x('w-4 h-4') +
            '</button>' +
          '</div>' +

          (p.step === 'ask'
            ? '<div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">' +
                '<button type="button" data-action="analysis-gps-auto" ' + (p.busy ? 'disabled ' : '') +
                  'class="py-2.5 px-4 text-xs font-bold text-white bg-[#6b102e] hover:bg-[#881337] disabled:opacity-50 rounded-xl inline-flex items-center justify-center gap-1.5">' +
                  icons.mapPin('w-3.5 h-3.5') +
                  '<span>' + (p.busy ? 'جاري تحديد الموقع...' : 'تحديد موقعي الحالي الآن') + '</span>' +
                '</button>' +
                '<button type="button" data-action="analysis-gps-manual-step" ' + (p.busy ? 'disabled ' : '') +
                  'class="py-2.5 px-4 text-xs font-bold border border-[#DDD4CA] dark:border-[#3A3035] hover:bg-[#FAF8F5] dark:hover:bg-[#1E191B] rounded-xl inline-flex items-center justify-center gap-1.5">' +
                  icons.externalLink('w-3.5 h-3.5') +
                  '<span>حفظ موقع بالرابط</span>' +
                '</button>' +
              '</div>' +
              '<button type="button" data-action="analysis-gps-close" class="w-full py-2 text-xs text-[#7A6F67] hover:text-[#1E1A18] dark:hover:text-white font-semibold">تخطي</button>'
            : '<div class="space-y-3">' +
                '<label class="block text-xs font-semibold space-y-1.5">' +
                  '<span>رابط خرائط جوجل (Google Maps)</span>' +
                  '<input type="url" dir="ltr" data-field="analysis-gps-manual-url" value="' + H.escAttr(p.manualUrl) + '" placeholder="https://maps.google.com/?q=..." class="w-full px-3 py-2 text-sm bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl" />' +
                '</label>' +
                '<div class="flex items-center gap-2">' +
                  '<button type="button" data-action="analysis-gps-manual-save" ' + (p.busy ? 'disabled ' : '') +
                    'class="flex-1 py-2.5 px-4 text-xs font-bold text-white bg-[#6b102e] hover:bg-[#881337] disabled:opacity-50 rounded-xl inline-flex items-center justify-center gap-1.5">' +
                    icons.save('w-3.5 h-3.5') +
                    '<span>' + (p.busy ? 'جاري الحفظ...' : 'حفظ الرابط') + '</span>' +
                  '</button>' +
                  '<button type="button" data-action="analysis-gps-back" class="py-2.5 px-4 text-xs font-semibold border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl">رجوع</button>' +
                '</div>' +
              '</div>') +
        '</div>' +
      '</div>'
    );
  }

  function renderAnalysisView(ctx) {
    ensureDefaults();
    const H = window.TagaddodApp;
    const icons = H.icons;
    const m = computeMetrics();

    const clientInput = H.renderSmartSuggestionInput({
      field: 'analysis:client',
      value: local.client,
      suggestions: ctx.savedClients,
      inputType: 'text',
      placeholder: 'مثال: مطعم البركة',
      inputClass: 'w-full px-3.5 py-2.5 min-h-[46px] text-sm font-semibold bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6b102e]/30',
    });

    const vehicleInput = H.renderSmartSuggestionInput({
      field: 'analysis:vehicle',
      value: local.vehicle,
      suggestions: ctx.savedVehicles,
      inputType: 'text',
      placeholder: 'اختر أو اكتب نوع العربية (إجباري)',
      inputClass: 'w-full px-3.5 py-2.5 min-h-[46px] text-sm font-semibold bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6b102e]/30',
    });

    return (
      '<div class="space-y-6">' +
        '<header class="relative overflow-hidden rounded-2xl p-4 sm:p-5 border border-emerald-400/35 bg-gradient-to-l from-[#10382B] via-[#0B2A20] to-[#071B15] text-white shadow-sm">' +
          '<div class="relative z-10 flex items-center justify-between gap-3">' +
            '<div class="flex items-center gap-3">' +
              '<span class="w-11 h-11 rounded-2xl bg-white/10 ring-1 ring-white/20 text-emerald-200 flex items-center justify-center shrink-0">' +
                icons.oilBeaker('w-5 h-5') +
              '</span>' +
              '<div>' +
                '<span class="inline-block text-[10px] font-bold tracking-wide text-emerald-200 bg-white/10 px-2 py-0.5 rounded-full mb-1">تحاليل المعمل</span>' +
                '<h1 class="text-lg sm:text-xl font-extrabold text-balance">تحليل عينات الزيت</h1>' +
                '<p class="text-xs text-white/80 mt-0.5">احسب نسبة المياه والشوائب، وخصم الكمية والسعر، وشارك التقرير كصورة فورية.</p>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</header>' +

        '<section class="bg-[#EDF2F7] dark:bg-[#0D0A0B] border-2 border-emerald-600 dark:border-emerald-500 rounded-2xl p-2.5 sm:p-5 space-y-3.5 sm:space-y-4">' +
          '<form id="analysisForm" data-enter-next="true" class="space-y-3.5 sm:space-y-4">' +
            '<div class="grid grid-cols-1 md:grid-cols-3 gap-3">' +
              '<label class="block bg-white dark:bg-[#161214] border-2 border-blue-500 dark:border-blue-400 rounded-2xl p-3 text-sm sm:text-base font-extrabold space-y-1.5">' +
                '<span class="text-blue-800 dark:text-blue-300">التاريخ</span>' +
                '<input type="date" data-field="analysis-date" value="' + H.escAttr(local.date) + '" required class="w-full px-3.5 py-2.5 min-h-[46px] text-sm font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6b102e]/30" />' +
              '</label>' +

              '<div class="block bg-white dark:bg-[#161214] border-2 border-emerald-600 dark:border-emerald-400 rounded-2xl p-3 text-sm sm:text-base font-extrabold space-y-1.5">' +
                '<span class="block text-emerald-800 dark:text-emerald-300">اسم العميل *</span>' +
                clientInput +
              '</div>' +

              '<div class="block bg-white dark:bg-[#161214] border-2 border-amber-500 dark:border-amber-400 rounded-2xl p-3 text-sm sm:text-base font-extrabold space-y-1.5">' +
                '<span class="block text-amber-800 dark:text-amber-300">نوع العربية *</span>' +
                '<div id="analysisVehicleQuickPicks" class="flex flex-wrap gap-1.5 mb-2">' +
                  renderVehicleQuickPicks() +
                '</div>' +
                vehicleInput +
              '</div>' +
            '</div>' +

            '<div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">' +
              '<label class="block bg-white dark:bg-[#161214] border-2 border-[#6b102e] dark:border-rose-400 rounded-2xl p-3 text-sm sm:text-base font-extrabold space-y-1.5">' +
                '<span class="text-[#6b102e] dark:text-rose-300">وزن العينة الكلي (جم) *</span>' +
                '<input type="number" step="0.1" min="0" data-field="analysis-total" value="' + H.escAttr(local.total) + '" placeholder="مثال: 100" required class="w-full px-3.5 py-2.5 min-h-[46px] text-sm font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6b102e]/30" />' +
              '</label>' +

              '<label class="block bg-white dark:bg-[#161214] border-2 border-sky-500 dark:border-sky-400 rounded-2xl p-3 text-sm sm:text-base font-extrabold space-y-1.5">' +
                '<span class="text-sky-800 dark:text-sky-300">المياه (جم)</span>' +
                '<input type="number" step="0.1" min="0" data-field="analysis-water" value="' + H.escAttr(local.water) + '" placeholder="0" class="w-full px-3.5 py-2.5 min-h-[46px] text-sm font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6b102e]/30" />' +
              '</label>' +

              '<label class="block bg-white dark:bg-[#161214] border-2 border-orange-500 dark:border-orange-400 rounded-2xl p-3 text-sm sm:text-base font-extrabold space-y-1.5">' +
                '<span class="text-orange-800 dark:text-orange-300">الشوائب (جم)</span>' +
                '<input type="number" step="0.1" min="0" data-field="analysis-solids" value="' + H.escAttr(local.solids) + '" placeholder="0" class="w-full px-3.5 py-2.5 min-h-[46px] text-sm font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6b102e]/30" />' +
              '</label>' +

              '<label class="block bg-white dark:bg-[#161214] border-2 border-purple-500 dark:border-purple-400 rounded-2xl p-3 text-sm sm:text-base font-extrabold space-y-1.5">' +
                '<span class="text-purple-800 dark:text-purple-300">الأحماض (%) *</span>' +
                '<input type="number" step="0.1" min="0" data-field="analysis-acids" value="' + H.escAttr(local.acids) + '" placeholder="إجباري (مثال: 3.5)" required class="w-full px-3.5 py-2.5 min-h-[46px] text-sm font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6b102e]/30" />' +
              '</label>' +

              '<label class="block bg-white dark:bg-[#161214] border-2 border-indigo-500 dark:border-indigo-400 rounded-2xl p-3 text-sm sm:text-base font-extrabold space-y-1.5">' +
                '<span class="text-indigo-800 dark:text-indigo-300">كمية الزيت (كجم)</span>' +
                '<input type="number" step="1" min="0" data-field="analysis-qty" value="' + H.escAttr(local.qty) + '" placeholder="مثال: 500" class="w-full px-3.5 py-2.5 min-h-[46px] text-sm font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6b102e]/30" />' +
              '</label>' +

              '<label class="block bg-white dark:bg-[#161214] border-2 border-teal-500 dark:border-teal-400 rounded-2xl p-3 text-sm sm:text-base font-extrabold space-y-1.5">' +
                '<span class="text-teal-800 dark:text-teal-300">سعر الكيلو (ج.م)</span>' +
                '<input type="number" step="0.5" min="0" data-field="analysis-price" value="' + H.escAttr(local.price) + '" placeholder="اختياري" class="w-full px-3.5 py-2.5 min-h-[46px] text-sm font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#6b102e]/30" />' +
              '</label>' +
            '</div>' +

            '<div class="flex flex-wrap items-center gap-2.5 pt-1">' +
              '<button type="submit" ' + (!m.valid ? 'disabled ' : '') +
                'class="px-5 py-3 text-sm font-extrabold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 rounded-xl inline-flex items-center gap-2 transition-colors">' +
                icons.save('w-4 h-4') +
                '<span>اعتماد وتجهيز التقرير</span>' +
              '</button>' +
              '<button type="button" data-action="analysis-reset" ' +
                'class="px-4 py-3 text-sm font-bold border-2 border-[#C8BFB6] dark:border-[#3A3035] bg-white dark:bg-[#161214] hover:bg-[#FAF8F5] dark:hover:bg-[#1E191B] rounded-xl inline-flex items-center gap-1.5 transition-colors">' +
                icons.rotateCcw('w-4 h-4') +
                '<span>تفريغ النموذج</span>' +
              '</button>' +
            '</div>' +
          '</form>' +
        '</section>' +

        '<div id="analysisMetricsSlot">' + renderMetricsHtml(m) + '</div>' +
        '<div id="analysisSavedSlot">' + renderSavedSection() + '</div>' +
        '<div id="analysisGpsModalSlot">' + renderGpsModal() + '</div>' +
      '</div>'
    );
  }

  function updateDerivedAnalysisUi() {
    const m = computeMetrics();
    const metricsEl = document.getElementById('analysisMetricsSlot');
    if (metricsEl) metricsEl.innerHTML = renderMetricsHtml(m);
    const submitBtn = document.querySelector('#analysisForm button[type="submit"]');
    if (submitBtn) submitBtn.disabled = !m.valid;
    const quickPicks = document.getElementById('analysisVehicleQuickPicks');
    if (quickPicks) quickPicks.innerHTML = renderVehicleQuickPicks();
  }

  function bindAnalysisEvents(rootEl, ctx) {
    const H = window.TagaddodApp;

    H.bindSmartSuggestionField(rootEl, 'analysis:client', function () { return local.client; }, function (val) {
      local.client = val;
    });

    H.bindSmartSuggestionField(rootEl, 'analysis:vehicle', function () { return local.vehicle; }, function (val) {
      local.vehicle = val;
      const quickPicks = document.getElementById('analysisVehicleQuickPicks');
      if (quickPicks) quickPicks.innerHTML = renderVehicleQuickPicks();
    });

    rootEl.addEventListener('input', function (e) {
      const target = e.target;
      if (!target || !target.dataset) return;
      const f = target.dataset.field;
      if (!f) return;
      if (f === 'analysis-date') { local.date = target.value; return; }
      if (f === 'analysis-total') { local.total = target.value; updateDerivedAnalysisUi(); return; }
      if (f === 'analysis-water') { local.water = target.value; updateDerivedAnalysisUi(); return; }
      if (f === 'analysis-solids') { local.solids = target.value; updateDerivedAnalysisUi(); return; }
      if (f === 'analysis-acids') { local.acids = target.value; updateDerivedAnalysisUi(); return; }
      if (f === 'analysis-qty') { local.qty = target.value; updateDerivedAnalysisUi(); return; }
      if (f === 'analysis-price') { local.price = target.value; updateDerivedAnalysisUi(); return; }
      if (f === 'analysis-gps-manual-url' && local.gpsPrompt) {
        local.gpsPrompt.manualUrl = target.value;
      }
    });

    rootEl.addEventListener('click', async function (e) {
      const btn = e.target.closest ? e.target.closest('[data-action]') : null;
      if (!btn) return;
      const action = btn.dataset.action;

      if (action === 'analysis-pick-vehicle') {
        const val = btn.dataset.val || '';
        local.vehicle = local.vehicle.trim() === val ? '' : val;
        const inp = rootEl.querySelector('[data-smart-input="analysis:vehicle"]');
        if (inp) {
          inp.value = local.vehicle;
          H.refreshSmartFieldChrome(rootEl, 'analysis:vehicle', local.vehicle);
        }
        const quickPicks = document.getElementById('analysisVehicleQuickPicks');
        if (quickPicks) quickPicks.innerHTML = renderVehicleQuickPicks();
        return;
      }

      if (action === 'analysis-reset') {
        local.client = '';
        local.vehicle = '';
        local.total = '';
        local.water = '';
        local.solids = '';
        local.acids = '';
        local.qty = '';
        local.price = '';
        local.lastSaved = null;
        H.rerender();
        return;
      }

      if (action === 'analysis-share-image') {
        if (!local.lastSaved || local.sharing) return;
        local.sharing = true;
        const savedSlot = document.getElementById('analysisSavedSlot');
        if (savedSlot) savedSlot.innerHTML = renderSavedSection();
        try {
          const res = await generateAndShareAnalysisImage({
            logoUrl: ctx.logoUrl,
            repName: ctx.user ? ctx.user.name : '',
            client: local.lastSaved.client,
            vehicle: local.lastSaved.vehicle,
            date: local.lastSaved.date,
            total: local.lastSaved.totalG,
            water: local.lastSaved.waterG,
            solids: local.lastSaved.solidsG,
            acids: local.lastSaved.acidsPct,
            qty: local.lastSaved.quantityKg,
            price: local.lastSaved.pricePerKg,
          });
          if (res === 'downloaded') {
            ctx.onToast('تم تنزيل صورة تقرير التحليل على جهازك.', 'success');
          }
        } catch (err) {
          ctx.onToast((err && err.message) || 'تعذر إنشاء صورة التقرير.', 'error');
        } finally {
          local.sharing = false;
          const slot = document.getElementById('analysisSavedSlot');
          if (slot) slot.innerHTML = renderSavedSection();
        }
        return;
      }

      if (action === 'analysis-copy-text') {
        if (!local.lastSaved) return;
        try {
          await navigator.clipboard.writeText(formatAnalysisMetricsText(local.lastSaved));
          ctx.onToast('تم نسخ تقرير التحليل بنجاح.', 'success');
        } catch (eCopy) {
          ctx.onToast('تعذر النسخ إلى الحافظة.', 'error');
        }
        return;
      }

      if (action === 'analysis-gps-close') {
        local.gpsPrompt = null;
        const slot = document.getElementById('analysisGpsModalSlot');
        if (slot) slot.innerHTML = '';
        return;
      }

      if (action === 'analysis-gps-manual-step' && local.gpsPrompt) {
        local.gpsPrompt.step = 'manual';
        const slot = document.getElementById('analysisGpsModalSlot');
        if (slot) slot.innerHTML = renderGpsModal();
        return;
      }

      if (action === 'analysis-gps-back' && local.gpsPrompt) {
        local.gpsPrompt.step = 'ask';
        const slot = document.getElementById('analysisGpsModalSlot');
        if (slot) slot.innerHTML = renderGpsModal();
        return;
      }

      if (action === 'analysis-gps-auto' && local.gpsPrompt) {
        local.gpsPrompt.busy = true;
        const slot = document.getElementById('analysisGpsModalSlot');
        if (slot) slot.innerHTML = renderGpsModal();
        try {
          const coords = await ctx.onRequestGps();
          const mapsUrl = 'https://www.google.com/maps?q=' + coords.lat + ',' + coords.lng;
          await ctx.onSaveClientLocation({
            clientName: local.gpsPrompt.clientName,
            mapsUrl: mapsUrl,
            lat: coords.lat,
            lng: coords.lng,
          });
          local.gpsPrompt = null;
          ctx.onToast('تم حفظ موقع العميل بالإحداثيات بنجاح.', 'success');
        } catch (err) {
          if (local.gpsPrompt) local.gpsPrompt.busy = false;
          ctx.onToast((err && err.message) || 'تعذر تحديد الموقع.', 'error', 6000);
        } finally {
          const slot2 = document.getElementById('analysisGpsModalSlot');
          if (slot2) slot2.innerHTML = renderGpsModal();
        }
        return;
      }

      if (action === 'analysis-gps-manual-save' && local.gpsPrompt) {
        const cleanUrl = local.gpsPrompt.manualUrl.trim();
        if (!cleanUrl || !/^https?:\/\//i.test(cleanUrl)) {
          ctx.onToast('أدخل رابط خرائط صحيح يبدأ بـ http أو https.', 'warning');
          return;
        }
        local.gpsPrompt.busy = true;
        const slot = document.getElementById('analysisGpsModalSlot');
        if (slot) slot.innerHTML = renderGpsModal();
        try {
          await ctx.onSaveClientLocation({
            clientName: local.gpsPrompt.clientName,
            mapsUrl: cleanUrl,
          });
          local.gpsPrompt = null;
          ctx.onToast('تم حفظ رابط موقع العميل بنجاح.', 'success');
        } catch (err) {
          if (local.gpsPrompt) local.gpsPrompt.busy = false;
          ctx.onToast((err && err.message) || 'تعذر حفظ الموقع.', 'error', 6000);
        } finally {
          const slot2 = document.getElementById('analysisGpsModalSlot');
          if (slot2) slot2.innerHTML = renderGpsModal();
        }
      }
    });

    const form = document.getElementById('analysisForm');
    if (form) {
      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        const m = computeMetrics();
        if (!local.date || !local.client.trim()) {
          ctx.onToast('أكمل التاريخ واسم العميل أولاً.', 'warning');
          return;
        }
        if (!local.vehicle.trim()) {
          ctx.onToast('من فضلك اختر أو اكتب نوع العربية أولاً.', 'warning');
          return;
        }
        if (!m.valid) {
          ctx.onToast(m.reason || 'راجع بيانات وزن العينة أولاً.', 'warning');
          return;
        }
        if (!m.hasAcids) {
          ctx.onToast('من فضلك أدخل نسبة الأحماض أولاً.', 'warning');
          const acidsInp = form.querySelector('[data-field="analysis-acids"]');
          if (acidsInp) acidsInp.focus();
          return;
        }

        const cleanClient = local.client.trim();
        const cleanVehicle = local.vehicle.trim();
        const saved = {
          client: cleanClient,
          vehicle: cleanVehicle,
          date: local.date,
          totalG: m.total,
          waterG: m.water,
          solidsG: m.solids,
          oilG: m.oil,
          acidsPct: m.acids,
          waterPct: m.waterPct,
          solidsPct: m.solidsPct,
          oilPct: m.oilPct,
          deductWaterPct: m.deductWaterPct,
          deductSolidsPct: m.deductSolidsPct,
          totalDeductionPct: m.totalDeductionPct,
          quantityKg: m.qty,
          netQtyKg: m.netQty,
          pricePerKg: m.price,
          finalPricePerKg: m.finalPrice,
          origTotalMoney: m.origTotalMoney,
          netTotalMoney: m.netTotalMoney,
        };

        local.lastSaved = saved;
        const savedSlot = document.getElementById('analysisSavedSlot');
        if (savedSlot) savedSlot.innerHTML = renderSavedSection();

        ctx.onRecordSavedInputs(cleanClient, cleanVehicle);
        ctx.onToast('تم تجهيز التقرير! يمكنك مشاركته الآن كصورة أو نص.', 'success');

        if (ctx.user) {
          const existing = (ctx.clientLocations || []).some(
            function (loc) { return normalizeClientKey(loc.clientName) === normalizeClientKey(cleanClient); }
          );
          if (!existing) {
            local.gpsPrompt = {
              clientName: cleanClient,
              step: 'ask',
              manualUrl: '',
              busy: false,
            };
            const slot = document.getElementById('analysisGpsModalSlot');
            if (slot) slot.innerHTML = renderGpsModal();
          }
        }
      });
    }
  }

  window.TagaddodAnalysis = {
    DEFAULT_VEHICLE_TYPES: DEFAULT_VEHICLE_TYPES,
    generateAndShareAnalysisImage: generateAndShareAnalysisImage,
    generateAndShareSettlementImage: generateAndShareSettlementImage,
    render: renderAnalysisView,
    bind: bindAnalysisEvents,
  };
})(window);
