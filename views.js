/**
 * views.js — الشاشات الثانوية للتطبيق
 * (تقفيل اليوم، البسكول والكارتات، بدل السفر، الإضافي، مواقع العملاء، تسوية العهدة، تحرك سيارة، السجلات، إدارة النظام)
 * TAGADDOD Fleet Operations
 */
(function (window) {
  'use strict';

  const PRIMARY_ADMIN_PHONE = '01276341407';

  function normalizeText(val) {
    return String(val || '').trim().toLowerCase().replace(/\s+/g, ' ');
  }

  function formatNumberEn(num) {
    return Number(num || 0).toLocaleString('en-US');
  }

  function getStatusBadgeClass(status) {
    if (status === 'approved') {
      return 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800';
    }
    if (status === 'rejected') {
      return 'bg-red-50 text-red-700 border border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-800';
    }
    if (status === 'sync-failed') {
      return 'bg-red-100 text-red-800 border border-red-300 dark:bg-red-950/60 dark:text-red-200 dark:border-red-700';
    }
    return 'bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800';
  }

  function getMonthLabelAr(ym) {
    const parts = String(ym || '').split('-');
    const year = Number(parts[0]);
    const month = Number(parts[1]);
    if (!year || !month) return ym;
    const months = [
      'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
      'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'
    ];
    return (months[month - 1] || String(month)) + ' ' + year;
  }

  function normalizeClosingDateStr(raw) {
    const s = String(raw || '').trim();
    if (!s) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    const slash = s.match(/^(\d{4})[\/](\d{1,2})[\/](\d{1,2})/);
    if (slash) {
      return slash[1] + '-' + slash[2].padStart(2, '0') + '-' + slash[3].padStart(2, '0');
    }
    const parsed = new Date(s);
    if (!isNaN(parsed.getTime())) {
      return (
        parsed.getFullYear() + '-' +
        String(parsed.getMonth() + 1).padStart(2, '0') + '-' +
        String(parsed.getDate()).padStart(2, '0')
      );
    }
    return s.slice(0, 10);
  }

  function parseCsvPhotos(raw) {
    return String(raw || '')
      .split(/\s*\|\s*|\s*,\s*(?=https?:)/i)
      .map(function (s) { return s.trim(); })
      .filter(Boolean);
  }

  // =========================================================================
  // 1. تقفيل اليوم (Daily Closing)
  // =========================================================================
  const closingState = {
    date: '',
    clientName: '',
    truckNumber: '',
    orderedQuantity: '',
    receivedQuantity: '',
    gratuity: '',
    invoicePhotos: [], // [{ dataUrl, name, type }]
    notes: '',
    saving: false,
    adminDateFilter: '',
  };

  function buildClosingShareText(H, data) {
    return [
      'تقفيل اليوم — مشغلي الحركة | TAGADDOD',
      'التاريخ: ' + H.formatShareDate(data.date),
      'اسم العميل: ' + data.clientName,
      'رقم العربية: ' + (data.truckNumber || '-'),
      'الكمية المطلوبة: ' + formatNumberEn(data.orderedQuantity) + ' كجم',
      'الكمية المستلمة: ' + formatNumberEn(data.receivedQuantity) + ' كجم',
      Number(data.gratuity || 0) > 0 ? ('الإكرامية: ' + H.formatMoney(data.gratuity)) : '',
      data.invoiceCount > 0 ? ('عدد صور الفواتير المرفقة: ' + data.invoiceCount) : '',
      data.notes ? ('ملاحظات: ' + data.notes) : '',
    ].filter(Boolean).join('\n');
  }

  function updateClosingPreview(H) {
    const box = document.getElementById('closingLiveSummary');
    if (!box) return;
    const ord = Number(closingState.orderedQuantity || 0);
    const rec = Number(closingState.receivedQuantity || 0);
    const diff = rec - ord;
    const grat = Number(closingState.gratuity || 0);
    box.innerHTML =
      '<div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">' +
        '<div class="p-2.5 rounded-xl bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428]">' +
          '<span class="block text-[11px] text-[#7A6F67] dark:text-[#A89E96]">الكمية المطلوبة</span>' +
          '<strong class="text-sm font-extrabold font-mono-tabular">' + formatNumberEn(ord) + ' كجم</strong>' +
        '</div>' +
        '<div class="p-2.5 rounded-xl bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428]">' +
          '<span class="block text-[11px] text-[#7A6F67] dark:text-[#A89E96]">الكمية المستلمة</span>' +
          '<strong class="text-sm font-extrabold font-mono-tabular text-emerald-700 dark:text-emerald-400">' + formatNumberEn(rec) + ' كجم</strong>' +
        '</div>' +
        '<div class="p-2.5 rounded-xl bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428]">' +
          '<span class="block text-[11px] text-[#7A6F67] dark:text-[#A89E96]">الفرق</span>' +
          '<strong class="text-sm font-extrabold font-mono-tabular ' + (diff < 0 ? 'text-red-600' : 'text-emerald-700 dark:text-emerald-400') + '">' +
            (diff > 0 ? '+' : '') + formatNumberEn(diff) + ' كجم' +
          '</strong>' +
        '</div>' +
        '<div class="p-2.5 rounded-xl bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428]">' +
          '<span class="block text-[11px] text-[#7A6F67] dark:text-[#A89E96]">الإكرامية والفواتير</span>' +
          '<strong class="text-sm font-extrabold font-mono-tabular text-[#6b102e] dark:text-amber-300">' +
            grat.toFixed(0) + ' ج.م · ' + closingState.invoicePhotos.length + ' صورة' +
          '</strong>' +
        '</div>' +
      '</div>';
  }

  function renderDailyClosingView(ctx) {
    const H = window.TagaddodApp;
    const icons = H.icons;
    if (!closingState.date) closingState.date = H.getTodayDateString();
    if (!closingState.adminDateFilter) closingState.adminDateFilter = H.getTodayDateString();

    const userPhone = H.normalizePhone(ctx.user && ctx.user.phone);
    const localMyClosings = (ctx.closings || []).filter(function (c) {
      return !userPhone || !c.ownerPhone || H.normalizePhone(c.ownerPhone) === userPhone;
    });

    const combinedSheet = [].concat(ctx.queuedCloseDays || [], ctx.sheetCloseDays || []);
    const filteredSheet = ctx.isAdmin && closingState.adminDateFilter !== 'ALL'
      ? combinedSheet.filter(function (c) { return normalizeClosingDateStr(c.date) === closingState.adminDateFilter; })
      : combinedSheet;

    const totalFilteredReceived = filteredSheet.reduce(function (s, c) {
      return s + (Number(c.receivedQuantity) || 0);
    }, 0);

    return (
      '<div class="space-y-6">' +
        '<header class="relative overflow-hidden rounded-2xl p-4 sm:p-5 border border-[#881337]/35 bg-gradient-to-l from-[#4A0B20] via-[#2B0713] to-[#19050B] text-white shadow-sm">' +
          '<img src="./assets/images/telecom_closing_card_1796847735212.jpg" alt="" class="absolute inset-0 w-full h-full object-cover opacity-20 mix-blend-luminosity pointer-events-none" />' +
          '<div class="relative z-10 flex items-center gap-3">' +
            '<span class="w-11 h-11 rounded-2xl bg-white/10 ring-1 ring-amber-400/40 text-amber-300 flex items-center justify-center shrink-0">' +
              icons.dailyClosing('w-5 h-5') +
            '</span>' +
            '<div>' +
              '<span class="inline-block text-[10px] font-bold tracking-wide text-amber-300 bg-white/10 px-2 py-0.5 rounded-full mb-1">عمليات التسليم والكميات</span>' +
              '<h1 class="text-lg sm:text-xl font-extrabold text-balance">تقفيل اليوم</h1>' +
              '<p class="text-xs text-white/80 mt-0.5">تسجيل الكميات المطلوبة والمستلمة، رقم العربية، صور الفواتير، والإكرامية.</p>' +
            '</div>' +
          '</div>' +
        '</header>' +

        '<section class="bg-[#EDF2F7] dark:bg-[#0D0A0B] border-2 border-[#6b102e] dark:border-amber-400 rounded-2xl p-2.5 sm:p-5 space-y-3.5 sm:space-y-4">' +
          '<form id="dailyClosingForm" data-enter-next="true" class="space-y-3.5 sm:space-y-4">' +
            '<div class="grid grid-cols-1 md:grid-cols-3 gap-3">' +
              '<label class="block bg-white dark:bg-[#161214] border-2 border-blue-500 dark:border-blue-400 rounded-2xl p-3 text-sm sm:text-base font-extrabold space-y-1.5">' +
                '<span class="text-blue-800 dark:text-blue-300">1. التاريخ *</span>' +
                '<input type="date" data-field="closing-date" value="' + H.escAttr(closingState.date) + '" required class="w-full px-3.5 py-2.5 min-h-[46px] text-sm font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl" />' +
              '</label>' +

              '<div class="block bg-white dark:bg-[#161214] border-2 border-emerald-600 dark:border-emerald-400 rounded-2xl p-3 text-sm sm:text-base font-extrabold space-y-1.5">' +
                '<span class="block text-emerald-800 dark:text-emerald-300">2. اسم العميل *</span>' +
                H.renderSmartSuggestionInput({
                  field: 'closing:client',
                  value: closingState.clientName,
                  suggestions: ctx.savedClients,
                  inputType: 'text',
                  placeholder: 'مثال: مطعم البركة',
                  inputClass: 'w-full px-3.5 py-2.5 min-h-[46px] text-sm font-semibold bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl',
                }) +
              '</div>' +

              '<div class="block bg-white dark:bg-[#161214] border-2 border-amber-500 dark:border-amber-400 rounded-2xl p-3 text-sm sm:text-base font-extrabold space-y-1.5">' +
                '<span class="block text-amber-800 dark:text-amber-300">3. رقم العربية / النوع *</span>' +
                H.renderSmartSuggestionInput({
                  field: 'closing:truck',
                  value: closingState.truckNumber,
                  suggestions: ctx.savedTrucks,
                  inputType: 'text',
                  placeholder: 'مثال: فنطاس 1234 / جامبو...',
                  inputClass: 'w-full px-3.5 py-2.5 min-h-[46px] text-sm font-semibold bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl',
                }) +
              '</div>' +
            '</div>' +

            '<div class="grid grid-cols-1 sm:grid-cols-3 gap-3">' +
              '<label class="block bg-white dark:bg-[#161214] border-2 border-indigo-500 dark:border-indigo-400 rounded-2xl p-3 text-sm sm:text-base font-extrabold space-y-1.5">' +
                '<span class="text-indigo-800 dark:text-indigo-300">4. الكمية المطلوبة (كجم) *</span>' +
                '<input type="number" min="1" step="1" data-field="closing-ordered" value="' + H.escAttr(closingState.orderedQuantity) + '" placeholder="مثال: 5000" required class="w-full px-3.5 py-2.5 min-h-[46px] text-sm font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl" />' +
              '</label>' +

              '<label class="block bg-white dark:bg-[#161214] border-2 border-teal-600 dark:border-teal-400 rounded-2xl p-3 text-sm sm:text-base font-extrabold space-y-1.5">' +
                '<span class="text-teal-800 dark:text-teal-300">5. الكمية المستلمة (كجم) *</span>' +
                '<input type="number" min="0" step="1" data-field="closing-received" value="' + H.escAttr(closingState.receivedQuantity) + '" placeholder="مثال: 4850" required class="w-full px-3.5 py-2.5 min-h-[46px] text-sm font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl" />' +
              '</label>' +

              '<label class="block bg-white dark:bg-[#161214] border-2 border-purple-500 dark:border-purple-400 rounded-2xl p-3 text-sm sm:text-base font-extrabold space-y-1.5">' +
                '<span class="text-purple-800 dark:text-purple-300">الإكرامية (ج.م)</span>' +
                '<input type="number" min="0" step="1" data-field="closing-gratuity" value="' + H.escAttr(closingState.gratuity) + '" placeholder="0" class="w-full px-3.5 py-2.5 min-h-[46px] text-sm font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl" />' +
              '</label>' +
            '</div>' +

            '<div class="grid grid-cols-1 md:grid-cols-2 gap-3">' +
              '<div class="bg-white dark:bg-[#161214] border-2 border-[#6b102e] dark:border-rose-400 rounded-2xl p-3 space-y-2">' +
                '<span class="block text-sm font-extrabold text-[#6b102e] dark:text-rose-300">6. صور الفواتير / الإيصالات * (إجباري صورة واحدة على الأقل)</span>' +
                H.renderCompactPhotoPicker({
                  pickerId: 'closing-invoices',
                  photos: closingState.invoicePhotos,
                  multiple: true,
                  label: 'إضافة صور الفواتير',
                }) +
              '</div>' +

              '<label class="block bg-white dark:bg-[#161214] border-2 border-stone-400 dark:border-stone-500 rounded-2xl p-3 text-sm sm:text-base font-extrabold space-y-1.5">' +
                '<span class="text-[#3E3630] dark:text-[#D5CEC8]">ملاحظات إضافية</span>' +
                '<textarea rows="2" data-field="closing-notes" placeholder="أي ملاحظات على التسليم أو العجز..." class="w-full px-3.5 py-2 text-sm font-semibold bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl">' + H.esc(closingState.notes) + '</textarea>' +
              '</label>' +
            '</div>' +

            '<div id="closingLiveSummary"></div>' +

            '<div class="flex flex-wrap items-center gap-2.5 pt-1">' +
              '<button type="submit" ' + (closingState.saving ? 'disabled ' : '') +
                'class="px-5 py-3 text-sm font-extrabold text-white bg-[#6b102e] hover:bg-[#881337] disabled:opacity-50 rounded-xl inline-flex items-center gap-2">' +
                icons.save('w-4 h-4') +
                '<span>' + (closingState.saving ? 'جاري الحفظ...' : 'حفظ ومزامنة تقفيل اليوم') + '</span>' +
              '</button>' +
              '<button type="button" data-action="closing-share" ' +
                'class="px-4 py-3 text-sm font-bold border-2 border-emerald-600 text-emerald-700 dark:text-emerald-300 bg-white dark:bg-[#161214] rounded-xl inline-flex items-center gap-1.5">' +
                icons.share('w-4 h-4') +
                '<span>مشاركة التقفيل</span>' +
              '</button>' +
            '</div>' +
          '</form>' +
        '</section>' +

        // سجل تقفيلات Google Sheets
        '<section class="bg-white dark:bg-[#161214] border-2 border-[#E5DDD5] dark:border-[#2C2428] rounded-2xl p-4 sm:p-5 space-y-4">' +
          '<div class="flex flex-wrap items-center justify-between gap-3">' +
            '<div>' +
              '<h2 class="text-base font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">سجل تقفيل اليوم (المتزامن)</h2>' +
              '<p class="text-xs text-[#6B625C] dark:text-[#A89E96] font-mono-tabular">' +
                'عدد السجلات: ' + filteredSheet.length + ' · إجمالي الكمية المستلمة: ' + formatNumberEn(totalFilteredReceived) + ' كجم' +
              '</p>' +
            '</div>' +
            (ctx.isAdmin
              ? '<div class="flex flex-wrap items-center gap-2">' +
                  '<input type="date" data-field="closing-admin-date" value="' + (closingState.adminDateFilter === 'ALL' ? '' : H.escAttr(closingState.adminDateFilter)) + '" class="px-3 py-1.5 text-xs font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl" />' +
                  '<button type="button" data-action="closing-admin-all" class="px-3 py-1.5 text-xs font-bold rounded-xl border ' + (closingState.adminDateFilter === 'ALL' ? 'bg-[#6b102e] text-white border-[#6b102e]' : 'bg-[#FAF8F5] dark:bg-[#1E191B] border-[#DDD4CA] dark:border-[#3A3035]') + '">عرض الكل</button>' +
                '</div>'
              : '') +
          '</div>' +

          (filteredSheet.length === 0
            ? '<p class="text-center py-6 text-xs font-bold text-[#6B625C]">لا توجد سجلات تقفيل مطابقة للعرض.</p>'
            : '<div class="space-y-2.5">' +
                filteredSheet.slice(0, 40).map(function (c) {
                  const urls = parseCsvPhotos(c.invoicePhotoUrls || c.invoiceUrls || '');
                  return (
                    '<article class="rounded-xl border border-[#E5DDD5] dark:border-[#2C2428] bg-[#FAF8F5] dark:bg-[#1E191B] p-3 flex flex-wrap items-center justify-between gap-2">' +
                      '<div class="min-w-0 space-y-0.5">' +
                        '<div class="flex flex-wrap items-center gap-2">' +
                          '<strong class="text-sm font-extrabold">' + H.esc(c.clientName || '-') + '</strong>' +
                          '<span class="text-[11px] font-mono-tabular text-[#6B625C] dark:text-[#A89E96]">' + H.esc(normalizeClosingDateStr(c.date)) + '</span>' +
                          (c.isLocalQueue ? '<span class="px-2 py-0.5 text-[10px] font-bold rounded bg-amber-100 text-amber-800">قيد الإرسال</span>' : '') +
                        '</div>' +
                        '<p class="text-xs text-[#5E554F] dark:text-[#B5ABA3] font-mono-tabular">' +
                          (c.repName ? (H.esc(c.repName) + ' · ') : '') +
                          'عربية: ' + H.esc(c.truckNumber || '-') +
                          ' · مطلوب: ' + formatNumberEn(c.orderedQuantity) +
                          ' · مستلم: ' + formatNumberEn(c.receivedQuantity) + ' كجم' +
                          (Number(c.gratuity || 0) > 0 ? ' · إكرامية: ' + Number(c.gratuity).toFixed(0) : '') +
                        '</p>' +
                      '</div>' +
                      '<div class="flex items-center gap-2">' +
                        urls.map(function (u, i) {
                          const safeU = H.safeHttpUrl(u);
                          if (!safeU) return '';
                          return '<button type="button" data-action="open-lightbox" data-url="' + H.escAttr(safeU) + '" class="px-2.5 py-1 text-[11px] font-bold bg-white dark:bg-[#161214] border border-[#DDD4CA] dark:border-[#3A3035] rounded-lg">فاتورة ' + (i + 1) + '</button>';
                        }).join('') +
                        (!c.isLocalQueue && ctx.isAdmin
                          ? '<button type="button" data-action="closing-delete-sheet" data-id="' + H.escAttr(c.id) + '" class="p-1.5 text-red-600 hover:bg-red-50 rounded-lg" title="حذف">' + icons.trash('w-4 h-4') + '</button>'
                          : '') +
                      '</div>' +
                    '</article>'
                  );
                }).join('') +
              '</div>') +
        '</section>' +

        // المحفوظ محلياً على الجهاز
        (localMyClosings.length > 0
          ? '<section class="bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] rounded-2xl p-4 sm:p-5 space-y-3">' +
              '<h2 class="text-sm font-extrabold">السجل السريع المحفوظ على هذا الجهاز (' + localMyClosings.length + ')</h2>' +
              '<div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">' +
                localMyClosings.slice(0, 12).map(function (item) {
                  return (
                    '<div class="rounded-xl p-3 bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#2C2428] flex items-center justify-between gap-2">' +
                      '<div class="min-w-0">' +
                        '<p class="text-xs font-extrabold truncate">' + H.esc(item.clientName) + ' · ' + H.esc(item.truckNumber) + '</p>' +
                        '<p class="text-[11px] font-mono-tabular text-[#6B625C]">' + H.esc(item.date) + ' · مستلم: ' + formatNumberEn(item.receivedQuantity) + ' كجم</p>' +
                      '</div>' +
                      '<button type="button" data-action="closing-delete-local" data-id="' + H.escAttr(item.id) + '" class="p-1.5 text-red-600 hover:bg-red-50 rounded-lg">' + icons.trash('w-4 h-4') + '</button>' +
                    '</div>'
                  );
                }).join('') +
              '</div>' +
            '</section>'
          : '') +
      '</div>'
    );
  }

  function bindDailyClosingEvents(rootEl, ctx) {
    const H = window.TagaddodApp;
    updateClosingPreview(H);

    H.bindSmartSuggestionField(rootEl, 'closing:client', function () { return closingState.clientName; }, function (v) { closingState.clientName = v; });
    H.bindSmartSuggestionField(rootEl, 'closing:truck', function () { return closingState.truckNumber; }, function (v) { closingState.truckNumber = v; });

    H.bindCompactPhotoPicker(rootEl, 'closing-invoices', function () { return closingState.invoicePhotos; }, function (nextPhotos) {
      closingState.invoicePhotos = nextPhotos;
      updateClosingPreview(H);
    });

    rootEl.addEventListener('input', function (e) {
      const t = e.target;
      if (!t || !t.dataset) return;
      const f = t.dataset.field;
      if (f === 'closing-date') { closingState.date = t.value; return; }
      if (f === 'closing-ordered') { closingState.orderedQuantity = t.value; updateClosingPreview(H); return; }
      if (f === 'closing-received') { closingState.receivedQuantity = t.value; updateClosingPreview(H); return; }
      if (f === 'closing-gratuity') { closingState.gratuity = t.value; updateClosingPreview(H); return; }
      if (f === 'closing-notes') { closingState.notes = t.value; return; }
      if (f === 'closing-admin-date') {
        closingState.adminDateFilter = t.value || 'ALL';
        H.rerender();
      }
    });

    rootEl.addEventListener('click', async function (e) {
      const btn = e.target.closest ? e.target.closest('[data-action]') : null;
      if (!btn) return;
      const action = btn.dataset.action;

      if (action === 'closing-admin-all') {
        closingState.adminDateFilter = 'ALL';
        H.rerender();
        return;
      }

      if (action === 'closing-share') {
        const text = buildClosingShareText(H, {
          date: closingState.date,
          clientName: closingState.clientName.trim() || '-',
          truckNumber: closingState.truckNumber.trim() || '-',
          orderedQuantity: Number(closingState.orderedQuantity || 0),
          receivedQuantity: Number(closingState.receivedQuantity || 0),
          gratuity: Number(closingState.gratuity || 0),
          invoiceCount: closingState.invoicePhotos.length,
          notes: closingState.notes.trim(),
        });
        await ctx.onShareText('تقفيل اليوم', text);
        return;
      }

      if (action === 'closing-delete-local') {
        ctx.onDeleteLocalClosing(btn.dataset.id);
        return;
      }

      if (action === 'closing-delete-sheet') {
        if (!confirm('حذف سجل التقفيل نهائياً من Google Sheets؟')) return;
        await ctx.onDeleteSheetClosing(btn.dataset.id);
      }
    });

    const form = document.getElementById('dailyClosingForm');
    if (form) {
      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        if (closingState.saving) return;
        const cleanClient = closingState.clientName.trim();
        const cleanTruck = closingState.truckNumber.trim();
        const orderedQty = Number(closingState.orderedQuantity);
        const receivedQty = Number(closingState.receivedQuantity);
        const gratuityVal = Number(closingState.gratuity || 0);

        if (!closingState.date || !cleanClient || !cleanTruck) {
          ctx.onToast('أكمل التاريخ واسم العميل ورقم العربية أولاً.', 'warning');
          return;
        }
        if (!orderedQty || orderedQty <= 0) {
          ctx.onToast('أدخل الكمية المطلوبة (أكبر من صفر).', 'warning');
          return;
        }
        if (closingState.receivedQuantity === '' || receivedQty < 0) {
          ctx.onToast('أدخل الكمية المستلمة بشكل صحيح.', 'warning');
          return;
        }
        if (closingState.invoicePhotos.length === 0) {
          ctx.onToast('إرفاق صورة الفاتورة إجباري (صورة واحدة على الأقل).', 'warning');
          return;
        }

        closingState.saving = true;
        H.rerender();
        try {
          await ctx.onSaveClosing({
            date: closingState.date,
            clientName: cleanClient,
            truckNumber: cleanTruck,
            orderedQuantity: orderedQty,
            receivedQuantity: receivedQty,
            gratuity: gratuityVal,
            notes: closingState.notes.trim(),
            invoicePhotos: closingState.invoicePhotos.slice(),
          });
          closingState.clientName = '';
          closingState.orderedQuantity = '';
          closingState.receivedQuantity = '';
          closingState.gratuity = '';
          closingState.invoicePhotos = [];
          closingState.notes = '';
        } finally {
          closingState.saving = false;
          H.rerender();
        }
      });
    }
  }

  // =========================================================================
  // 2. البسكول والكارتات (Bascule & Tolls)
  // =========================================================================
  const basculeState = {
    date: '',
    editingCustody: false,
    custodyDraft: '',
    notes: '',
    rows: [{ clientName: '', amount: '', notes: '', photos: [] }],
    tolls: [{ label: '', amount: '', photos: [] }],
    saving: false,
  };

  function computeBasculeTotals() {
    const basculeSum = basculeState.rows.reduce(function (s, r) { return s + (Number(r.amount) || 0); }, 0);
    const tollsSum = basculeState.tolls.reduce(function (s, t) { return s + (Number(t.amount) || 0); }, 0);
    return {
      basculeSum: basculeSum,
      tollsSum: tollsSum,
      totalSpent: basculeSum + tollsSum,
    };
  }

  function buildBasculeShareText(H, data) {
    const lines = [
      'بيان البسكول والكارتات — ' + (data.repName || 'المندوب'),
      'التاريخ: ' + H.formatShareDate(data.date),
      '',
    ];
    if (data.rows.length > 0) {
      lines.push('البسكول:');
      data.rows.forEach(function (r, idx) {
        lines.push((idx + 1) + ') ' + (r.clientName || 'عميل') + ': ' + Number(r.amount || 0).toFixed(2) + ' ج.م' + (r.notes ? ' (' + r.notes + ')' : ''));
      });
      lines.push('');
    }
    if (data.tolls.length > 0) {
      lines.push('الكارتات:');
      data.tolls.forEach(function (t, idx) {
        lines.push((idx + 1) + ') ' + (t.label || 'كارتة') + ': ' + Number(t.amount || 0).toFixed(2) + ' ج.م');
      });
      lines.push('');
    }
    lines.push('إجمالي البسكول: ' + data.basculeSum.toFixed(2) + ' ج.م');
    lines.push('إجمالي الكارتات: ' + data.tollsSum.toFixed(2) + ' ج.م');
    lines.push('إجمالي المنصرف: ' + data.totalSpent.toFixed(2) + ' ج.م');
    lines.push('المتبقي من العهدة: ' + data.balanceAfter.toFixed(2) + ' ج.م');
    if (data.notes) lines.push('ملاحظات: ' + data.notes);
    return lines.join('\n');
  }

  function updateBasculeLiveSummary(ctx) {
    const box = document.getElementById('basculeLiveSummary');
    if (!box) return;
    const t = computeBasculeTotals();
    const after = Math.max(0, Number(ctx.ledger.currentBalance || 0) - t.totalSpent);
    box.innerHTML =
      '<div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">' +
        '<div class="p-2.5 rounded-xl bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428]">' +
          '<span class="block text-[11px] text-[#7A6F67]">إجمالي البسكول</span>' +
          '<strong class="text-sm font-extrabold font-mono-tabular">' + t.basculeSum.toFixed(2) + ' ج.م</strong>' +
        '</div>' +
        '<div class="p-2.5 rounded-xl bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428]">' +
          '<span class="block text-[11px] text-[#7A6F67]">إجمالي الكارتات</span>' +
          '<strong class="text-sm font-extrabold font-mono-tabular">' + t.tollsSum.toFixed(2) + ' ج.م</strong>' +
        '</div>' +
        '<div class="p-2.5 rounded-xl bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428]">' +
          '<span class="block text-[11px] text-[#7A6F67]">إجمالي الخصم الآن</span>' +
          '<strong class="text-sm font-extrabold font-mono-tabular text-red-600">' + t.totalSpent.toFixed(2) + ' ج.م</strong>' +
        '</div>' +
        '<div class="p-2.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-400">' +
          '<span class="block text-[11px] text-emerald-700 dark:text-emerald-300">المتبقي بالعهدة بعد الخصم</span>' +
          '<strong class="text-sm font-extrabold font-mono-tabular text-emerald-800 dark:text-emerald-200">' + after.toFixed(2) + ' ج.م</strong>' +
        '</div>' +
      '</div>';
  }

  function renderBasculeTollsView(ctx) {
    const H = window.TagaddodApp;
    const icons = H.icons;
    if (!basculeState.date) basculeState.date = H.getTodayDateString();

    const ledger = ctx.ledger || { fixedCustody: 0, currentBalance: 0, entries: [] };
    const sheetCustody = (ctx.sheetCustodySettlements || []).filter(function (s) {
      if (ctx.isAdmin) return true;
      return H.normalizePhone(s.ownerPhone) === H.normalizePhone(ctx.user && ctx.user.phone);
    });
    const latestSettlement = sheetCustody[0] || null;

    return (
      '<div class="space-y-6">' +
        '<header class="relative overflow-hidden rounded-2xl p-4 sm:p-5 border border-amber-400/35 bg-gradient-to-l from-[#3E2707] via-[#281904] to-[#170E02] text-white shadow-sm">' +
          '<img src="./assets/images/telecom_bascule_card_1796847735290.jpg" alt="" class="absolute inset-0 w-full h-full object-cover opacity-20 mix-blend-luminosity pointer-events-none" />' +
          '<div class="relative z-10 flex items-center gap-3">' +
            '<span class="w-11 h-11 rounded-2xl bg-white/10 ring-1 ring-amber-400/40 text-amber-300 flex items-center justify-center shrink-0">' +
              icons.basculeToll('w-5 h-5') +
            '</span>' +
            '<div>' +
              '<span class="inline-block text-[10px] font-bold tracking-wide text-amber-300 bg-white/10 px-2 py-0.5 rounded-full mb-1">مصروفات الميزان والطرق</span>' +
              '<h1 class="text-lg sm:text-xl font-extrabold">البسكول والكارتات والعهدة</h1>' +
              '<p class="text-xs text-white/80 mt-0.5">خصم مصروفات الميزان والكارتات من عهدتك مع حفظ صور الإيصالات.</p>' +
            '</div>' +
          '</div>' +
        '</header>' +

        // بطاقة العهدة
        '<section class="bg-white dark:bg-[#161214] border-2 border-[#6b102e]/60 dark:border-amber-400/60 rounded-2xl p-4 sm:p-5 space-y-3">' +
          '<div class="flex flex-wrap items-center justify-between gap-3">' +
            '<div>' +
              '<p class="text-xs text-[#6B625C] dark:text-[#A89E96] font-bold">رصيد العهدة الحالي المتاح</p>' +
              '<p class="text-2xl font-extrabold font-mono-tabular text-[#6b102e] dark:text-amber-300 mt-0.5">' +
                H.formatMoney(ledger.currentBalance) +
              '</p>' +
              '<p class="text-[11px] font-mono-tabular text-[#7A6F67]">العهدة الثابتة: ' + H.formatMoney(ledger.fixedCustody) + '</p>' +
            '</div>' +
            (basculeState.editingCustody
              ? '<div class="flex flex-wrap items-center gap-2">' +
                  '<input type="number" min="0" step="1" data-field="bascule-custody-draft" value="' + H.escAttr(basculeState.custodyDraft) + '" placeholder="مبلغ العهدة" class="w-32 px-3 py-1.5 text-sm font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl" />' +
                  '<button type="button" data-action="bascule-save-custody" class="px-3 py-1.5 text-xs font-bold text-white bg-emerald-700 rounded-xl">حفظ</button>' +
                  '<button type="button" data-action="bascule-cancel-custody" class="px-3 py-1.5 text-xs font-bold border border-[#DDD4CA] rounded-xl">إلغاء</button>' +
                '</div>'
              : '<button type="button" data-action="bascule-edit-custody" class="px-3.5 py-2 text-xs font-bold bg-[#FDF2F6] dark:bg-[#2C141E] text-[#6b102e] dark:text-amber-300 border border-[#6b102e]/30 rounded-xl">تحديث قيمة العهدة الثابتة</button>') +
          '</div>' +

          (latestSettlement
            ? '<div class="p-3 rounded-xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#2C2428] text-xs flex flex-wrap items-center justify-between gap-2">' +
                '<span class="font-bold">آخر حركة مسجلة على الشيت: ' + H.esc(latestSettlement.date) + ' · منصرف: ' + H.formatMoney(latestSettlement.totalExpenses) + '</span>' +
                '<span class="font-mono-tabular font-extrabold text-emerald-700 dark:text-emerald-400">المتبقي بالشيت: ' + H.formatMoney(latestSettlement.remaining) + '</span>' +
              '</div>'
            : '') +
        '</section>' +

        // نموذج تسجيل البسكول والكارتات
        '<section class="bg-[#EDF2F7] dark:bg-[#0D0A0B] border-2 border-amber-500 dark:border-amber-400 rounded-2xl p-2.5 sm:p-5 space-y-4">' +
          '<form id="basculeForm" data-enter-next="true" class="space-y-4">' +
            '<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">' +
              '<label class="block bg-white dark:bg-[#161214] border-2 border-blue-500 dark:border-blue-400 rounded-2xl p-3 text-sm font-extrabold space-y-1.5">' +
                '<span class="text-blue-800 dark:text-blue-300">التاريخ</span>' +
                '<input type="date" data-field="bascule-date" value="' + H.escAttr(basculeState.date) + '" required class="w-full px-3 py-2 text-sm font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl" />' +
              '</label>' +
              '<label class="block bg-white dark:bg-[#161214] border-2 border-stone-400 dark:border-stone-500 rounded-2xl p-3 text-sm font-extrabold space-y-1.5">' +
                '<span>ملاحظات عامة</span>' +
                '<input type="text" data-field="bascule-notes" value="' + H.escAttr(basculeState.notes) + '" placeholder="اختياري..." class="w-full px-3 py-2 text-sm font-semibold bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl" />' +
              '</label>' +
            '</div>' +

            // صفوف البسكول
            '<div class="bg-white dark:bg-[#161214] border-2 border-amber-500/70 rounded-2xl p-3 sm:p-4 space-y-3">' +
              '<div class="flex items-center justify-between gap-2">' +
                '<h2 class="text-sm font-extrabold text-amber-800 dark:text-amber-300">بنود البسكول (الميزان)</h2>' +
                '<button type="button" data-action="bascule-add-row" class="px-3 py-1.5 text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 rounded-xl inline-flex items-center gap-1">' +
                  icons.plus('w-3.5 h-3.5') + '<span>إضافة بسكول</span>' +
                '</button>' +
              '</div>' +
              '<div class="space-y-3">' +
                basculeState.rows.map(function (row, idx) {
                  return (
                    '<div class="p-3 rounded-xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#2C2428] space-y-2.5">' +
                      '<div class="flex items-center justify-between gap-2">' +
                        '<span class="text-xs font-extrabold text-[#6b102e] dark:text-amber-300">بسكول #' + (idx + 1) + '</span>' +
                        (basculeState.rows.length > 1
                          ? '<button type="button" data-action="bascule-remove-row" data-idx="' + idx + '" class="text-xs font-bold text-red-600">حذف</button>'
                          : '') +
                      '</div>' +
                      '<div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">' +
                        '<div>' +
                          H.renderSmartSuggestionInput({
                            field: 'bascule:client:' + idx,
                            value: row.clientName,
                            suggestions: ctx.savedClients,
                            inputType: 'text',
                            placeholder: 'اسم العميل',
                            inputClass: 'w-full px-3 py-2 text-sm font-semibold bg-white dark:bg-[#161214] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl',
                          }) +
                        '</div>' +
                        '<input type="number" min="0" step="0.5" data-bascule-row="' + idx + '" data-sub="amount" value="' + H.escAttr(row.amount) + '" placeholder="المبلغ (ج.م)" class="w-full px-3 py-2 text-sm font-mono-tabular bg-white dark:bg-[#161214] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl" />' +
                        '<input type="text" data-bascule-row="' + idx + '" data-sub="notes" value="' + H.escAttr(row.notes) + '" placeholder="ملاحظة البسكول" class="w-full px-3 py-2 text-sm font-semibold bg-white dark:bg-[#161214] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl" />' +
                      '</div>' +
                      H.renderCompactPhotoPicker({
                        pickerId: 'bascule-row-photo-' + idx,
                        photos: row.photos || [],
                        multiple: true,
                        label: 'إيصال البسكول',
                      }) +
                    '</div>'
                  );
                }).join('') +
              '</div>' +
            '</div>' +

            // صفوف الكارتات
            '<div class="bg-white dark:bg-[#161214] border-2 border-indigo-500/70 rounded-2xl p-3 sm:p-4 space-y-3">' +
              '<div class="flex items-center justify-between gap-2">' +
                '<h2 class="text-sm font-extrabold text-indigo-800 dark:text-indigo-300">بنود الكارتات والطرق</h2>' +
                '<button type="button" data-action="bascule-add-toll" class="px-3 py-1.5 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl inline-flex items-center gap-1">' +
                  icons.plus('w-3.5 h-3.5') + '<span>إضافة كارتة</span>' +
                '</button>' +
              '</div>' +
              '<div class="space-y-3">' +
                basculeState.tolls.map(function (toll, idx) {
                  return (
                    '<div class="p-3 rounded-xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#2C2428] space-y-2.5">' +
                      '<div class="flex items-center justify-between gap-2">' +
                        '<span class="text-xs font-extrabold text-indigo-700 dark:text-indigo-300">كارتة #' + (idx + 1) + '</span>' +
                        (basculeState.tolls.length > 1
                          ? '<button type="button" data-action="bascule-remove-toll" data-idx="' + idx + '" class="text-xs font-bold text-red-600">حذف</button>'
                          : '') +
                      '</div>' +
                      '<div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">' +
                        '<div>' +
                          H.renderSmartSuggestionInput({
                            field: 'bascule:tollLabel:' + idx,
                            value: toll.label,
                            suggestions: ctx.savedTollLabels,
                            inputType: 'text',
                            placeholder: 'اسم الكارتة / البوابة',
                            inputClass: 'w-full px-3 py-2 text-sm font-semibold bg-white dark:bg-[#161214] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl',
                          }) +
                        '</div>' +
                        '<input type="number" min="0" step="0.5" data-bascule-toll="' + idx + '" data-sub="amount" value="' + H.escAttr(toll.amount) + '" placeholder="المبلغ (ج.م)" class="w-full px-3 py-2 text-sm font-mono-tabular bg-white dark:bg-[#161214] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl" />' +
                      '</div>' +
                      H.renderCompactPhotoPicker({
                        pickerId: 'bascule-toll-photo-' + idx,
                        photos: toll.photos || [],
                        multiple: true,
                        label: 'صورة الكارتة',
                      }) +
                    '</div>'
                  );
                }).join('') +
              '</div>' +
            '</div>' +

            '<div id="basculeLiveSummary"></div>' +

            '<div class="flex flex-wrap items-center gap-2.5">' +
              '<button type="submit" ' + (basculeState.saving ? 'disabled ' : '') +
                'class="px-5 py-3 text-sm font-extrabold text-white bg-[#6b102e] hover:bg-[#881337] disabled:opacity-50 rounded-xl inline-flex items-center gap-2">' +
                icons.save('w-4 h-4') +
                '<span>' + (basculeState.saving ? 'جاري التسجيل...' : 'حفظ وخصم من العهدة ومزامنة الشيت') + '</span>' +
              '</button>' +
              '<button type="button" data-action="bascule-share" ' +
                'class="px-4 py-3 text-sm font-bold border-2 border-emerald-600 text-emerald-700 dark:text-emerald-300 bg-white dark:bg-[#161214] rounded-xl inline-flex items-center gap-1.5">' +
                icons.share('w-4 h-4') +
                '<span>مشاركة البيان</span>' +
              '</button>' +
            '</div>' +
          '</form>' +
        '</section>' +

        // سجل العمليات المحلية
        (ledger.entries.length > 0
          ? '<section class="bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] rounded-2xl p-4 sm:p-5 space-y-3">' +
              '<h2 class="text-sm font-extrabold">سجل عمليات البسكول والكارتات (' + ledger.entries.length + ')</h2>' +
              '<div class="space-y-2.5">' +
                ledger.entries.slice(0, 20).map(function (ent) {
                  return (
                    '<article class="rounded-xl p-3 bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#2C2428] flex flex-wrap items-center justify-between gap-2">' +
                      '<div class="min-w-0">' +
                        '<p class="text-xs font-extrabold font-mono-tabular">' + H.esc(ent.date) + ' · إجمالي الخصم: ' + Number(ent.totalDeducted || 0).toFixed(2) + ' ج.م</p>' +
                        '<p class="text-[11px] text-[#6B625C] dark:text-[#A89E96] font-mono-tabular">' +
                          'بسكول: ' + Number(ent.basculeTotal || 0).toFixed(0) + ' · كارتات: ' + Number(ent.tollsTotal || 0).toFixed(0) +
                          ' · المتبقي بعد العملية: ' + Number(ent.balanceAfter || 0).toFixed(2) + ' ج.م' +
                        '</p>' +
                      '</div>' +
                      '<button type="button" data-action="bascule-delete-entry" data-id="' + H.escAttr(ent.id) + '" class="px-2.5 py-1 text-xs font-bold text-red-600 hover:bg-red-50 rounded-lg">حذف واسترداد</button>' +
                    '</article>'
                  );
                }).join('') +
              '</div>' +
            '</section>'
          : '') +
      '</div>'
    );
  }

  function bindBasculeTollsEvents(rootEl, ctx) {
    const H = window.TagaddodApp;
    updateBasculeLiveSummary(ctx);

    basculeState.rows.forEach(function (r, idx) {
      H.bindSmartSuggestionField(rootEl, 'bascule:client:' + idx, function () { return r.clientName; }, function (v) { r.clientName = v; }, 'bascule:client');
      H.bindCompactPhotoPicker(rootEl, 'bascule-row-photo-' + idx, function () { return r.photos; }, function (photos) { r.photos = photos; });
    });

    basculeState.tolls.forEach(function (t, idx) {
      H.bindSmartSuggestionField(rootEl, 'bascule:tollLabel:' + idx, function () { return t.label; }, function (v) { t.label = v; }, 'bascule:tollLabel');
      H.bindCompactPhotoPicker(rootEl, 'bascule-toll-photo-' + idx, function () { return t.photos; }, function (photos) { t.photos = photos; });
    });

    rootEl.addEventListener('input', function (e) {
      const target = e.target;
      if (!target || !target.dataset) return;
      if (target.dataset.field === 'bascule-date') { basculeState.date = target.value; return; }
      if (target.dataset.field === 'bascule-notes') { basculeState.notes = target.value; return; }
      if (target.dataset.field === 'bascule-custody-draft') { basculeState.custodyDraft = target.value; return; }
      if (target.dataset.basculeRow !== undefined) {
        const i = Number(target.dataset.basculeRow);
        if (basculeState.rows[i]) {
          basculeState.rows[i][target.dataset.sub] = target.value;
          updateBasculeLiveSummary(ctx);
        }
        return;
      }
      if (target.dataset.basculeToll !== undefined) {
        const i2 = Number(target.dataset.basculeToll);
        if (basculeState.tolls[i2]) {
          basculeState.tolls[i2][target.dataset.sub] = target.value;
          updateBasculeLiveSummary(ctx);
        }
      }
    });

    rootEl.addEventListener('click', async function (e) {
      const btn = e.target.closest ? e.target.closest('[data-action]') : null;
      if (!btn) return;
      const action = btn.dataset.action;

      if (action === 'bascule-edit-custody') {
        basculeState.editingCustody = true;
        basculeState.custodyDraft = String(ctx.ledger.fixedCustody || '');
        H.rerender();
        return;
      }
      if (action === 'bascule-cancel-custody') {
        basculeState.editingCustody = false;
        H.rerender();
        return;
      }
      if (action === 'bascule-save-custody') {
        const val = Number(basculeState.custodyDraft);
        if (isNaN(val) || val < 0) {
          ctx.onToast('أدخل مبلغ عهدة صحيح.', 'warning');
          return;
        }
        ctx.onUpdateFixedCustody(val);
        basculeState.editingCustody = false;
        H.rerender();
        return;
      }
      if (action === 'bascule-add-row') {
        basculeState.rows.push({ clientName: '', amount: '', notes: '', photos: [] });
        H.rerender();
        return;
      }
      if (action === 'bascule-remove-row') {
        basculeState.rows.splice(Number(btn.dataset.idx), 1);
        H.rerender();
        return;
      }
      if (action === 'bascule-add-toll') {
        basculeState.tolls.push({ label: '', amount: '', photos: [] });
        H.rerender();
        return;
      }
      if (action === 'bascule-remove-toll') {
        basculeState.tolls.splice(Number(btn.dataset.idx), 1);
        H.rerender();
        return;
      }
      if (action === 'bascule-delete-entry') {
        if (!confirm('حذف العملية وإرجاع قيمتها للعهدة؟')) return;
        ctx.onDeleteEntry(btn.dataset.id);
        return;
      }
      if (action === 'bascule-share') {
        const t = computeBasculeTotals();
        const text = buildBasculeShareText(H, {
          repName: ctx.user ? ctx.user.name : 'المندوب',
          date: basculeState.date,
          rows: basculeState.rows.filter(function (r) { return r.clientName || Number(r.amount) > 0; }),
          tolls: basculeState.tolls.filter(function (tl) { return tl.label || Number(tl.amount) > 0; }),
          basculeSum: t.basculeSum,
          tollsSum: t.tollsSum,
          totalSpent: t.totalSpent,
          balanceAfter: Math.max(0, Number(ctx.ledger.currentBalance || 0) - t.totalSpent),
          notes: basculeState.notes.trim(),
        });
        await ctx.onShareText('البسكول والكارتات', text);
      }
    });

    const form = document.getElementById('basculeForm');
    if (form) {
      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        if (basculeState.saving) return;
        const t = computeBasculeTotals();
        if (t.totalSpent <= 0) {
          ctx.onToast('أدخل مبلغاً واحداً على الأقل في البسكول أو الكارتات.', 'warning');
          return;
        }
        const validRows = basculeState.rows.filter(function (r) { return r.clientName.trim() || Number(r.amount) > 0; });
        const validTolls = basculeState.tolls.filter(function (tl) { return tl.label.trim() || Number(tl.amount) > 0; });

        basculeState.saving = true;
        H.rerender();
        try {
          await ctx.onSaveEntry({
            date: basculeState.date,
            notes: basculeState.notes.trim(),
            rows: validRows,
            tolls: validTolls,
            basculeTotal: t.basculeSum,
            tollsTotal: t.tollsSum,
            totalDeducted: t.totalSpent,
          });
          basculeState.rows = [{ clientName: '', amount: '', notes: '', photos: [] }];
          basculeState.tolls = [{ label: '', amount: '', photos: [] }];
          basculeState.notes = '';
        } finally {
          basculeState.saving = false;
          H.rerender();
        }
      });
    }
  }

  // =========================================================================
  // 3. تسجيل بدل السفر (TripFormView)
  // =========================================================================
  const tripState = {
    repPhone: '',
    date: '',
    place: '',
    client: '',
    submitting: false,
  };

  function getMatchedClientLocation(ctx, clientVal) {
    const clean = normalizeText(clientVal);
    if (!clean) return null;
    return (ctx.clientLocations || []).find(function (loc) {
      return normalizeText(loc.clientName) === clean;
    }) || null;
  }

  function findDuplicateTrip(H, ctx, targetPhone, date) {
    const norm = H.normalizePhone(targetPhone);
    const queued = (ctx.currentUserQueue || []).some(function (q) {
      return (
        q.action === 'add_trip' &&
        (q.status === 'queued' || q.status === 'failed') &&
        H.normalizePhone(q.payload.repPhone || (ctx.user && ctx.user.phone)) === norm &&
        String(q.payload.date || '').trim() === String(date || '').trim()
      );
    });
    if (queued) return true;
    return (ctx.trips || []).some(function (t) {
      return H.normalizePhone(t.ownerPhone || t.repPhone) === norm &&
        String(t.date || '').trim() === String(date || '').trim();
    });
  }

  function renderTripFormView(ctx) {
    const H = window.TagaddodApp;
    const icons = H.icons;
    if (!tripState.date) tripState.date = H.getTodayDateString();
    if (!tripState.repPhone && ctx.user) tripState.repPhone = H.normalizePhone(ctx.user.phone);
    const activeRepPhone = ctx.isAdmin ? (tripState.repPhone || H.normalizePhone(ctx.user.phone)) : H.normalizePhone(ctx.user.phone);
    const isDuplicate = findDuplicateTrip(H, ctx, activeRepPhone, tripState.date);
    const matchedLoc = getMatchedClientLocation(ctx, tripState.client);

    return (
      '<div class="space-y-6">' +
        '<header class="relative overflow-hidden rounded-2xl p-4 sm:p-5 border border-blue-400/35 bg-gradient-to-l from-[#102A4A] via-[#0B1D36] to-[#061224] text-white shadow-sm">' +
          '<img src="./assets/images/trip_delta_highway_1796759442206.jpg" alt="" class="absolute inset-0 w-full h-full object-cover opacity-20 mix-blend-luminosity pointer-events-none" />' +
          '<div class="relative z-10 flex items-center gap-3">' +
            '<span class="w-11 h-11 rounded-2xl bg-white/10 ring-1 ring-amber-400/40 text-amber-300 flex items-center justify-center shrink-0">' +
              icons.routeAllowance('w-5 h-5') +
            '</span>' +
            '<div>' +
              '<span class="inline-block text-[10px] font-bold tracking-wide text-sky-200 bg-white/10 px-2 py-0.5 rounded-full mb-1">حركة المندوب اليومية</span>' +
              '<h1 class="text-lg sm:text-xl font-extrabold">تسجيل بدل السفر</h1>' +
              '<p class="text-xs text-white/80 mt-0.5">يُسمح بتسجيل رحلة بدل سفر واحدة فقط في اليوم الواحد.</p>' +
            '</div>' +
          '</div>' +
        '</header>' +

        '<section class="bg-[#EDF2F7] dark:bg-[#0D0A0B] border-2 border-blue-600 dark:border-blue-400 rounded-2xl p-3 sm:p-5 space-y-4">' +
          '<div id="tripDuplicateBanner">' +
            (isDuplicate
              ? '<div class="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-300 dark:border-red-800 text-red-700 dark:text-red-300 text-xs sm:text-sm font-bold flex items-center gap-2">' +
                  icons.alertTriangle('w-4 h-4 shrink-0') +
                  '<span>تم تسجيل بدل سفر لهذا التاريخ (' + H.esc(tripState.date) + ') بالفعل. لا يمكن التكرار في نفس اليوم.</span>' +
                '</div>'
              : '') +
          '</div>' +

          '<form id="tripForm" data-enter-next="true" class="space-y-4">' +
            '<div class="grid grid-cols-1 md:grid-cols-2 gap-3">' +
              (ctx.isAdmin
                ? '<label class="block bg-white dark:bg-[#161214] border-2 border-indigo-500 dark:border-indigo-400 rounded-2xl p-3 text-sm font-extrabold space-y-1.5">' +
                    '<span class="text-indigo-800 dark:text-indigo-300">المندوب</span>' +
                    '<select data-field="trip-rep" class="w-full px-3.5 py-2.5 min-h-[46px] text-sm font-semibold bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl">' +
                      (ctx.accounts || []).map(function (acc) {
                        const ph = H.normalizePhone(acc.phone);
                        return '<option value="' + H.escAttr(ph) + '"' + (ph === activeRepPhone ? ' selected' : '') + '>' + H.esc(acc.name) + ' (' + H.esc(ph) + ')</option>';
                      }).join('') +
                    '</select>' +
                  '</label>'
                : '') +

              '<label class="block bg-white dark:bg-[#161214] border-2 border-blue-500 dark:border-blue-400 rounded-2xl p-3 text-sm font-extrabold space-y-1.5">' +
                '<span class="text-blue-800 dark:text-blue-300">التاريخ *</span>' +
                '<input type="date" data-field="trip-date" value="' + H.escAttr(tripState.date) + '" required class="w-full px-3.5 py-2.5 min-h-[46px] text-sm font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl" />' +
              '</label>' +

              '<div class="block bg-white dark:bg-[#161214] border-2 border-emerald-600 dark:border-emerald-400 rounded-2xl p-3 text-sm font-extrabold space-y-1.5">' +
                '<span class="block text-emerald-800 dark:text-emerald-300">اسم العميل *</span>' +
                H.renderSmartSuggestionInput({
                  field: 'trip:client',
                  value: tripState.client,
                  suggestions: ctx.savedClients,
                  inputType: 'text',
                  placeholder: 'اختر أو اكتب اسم العميل',
                  inputClass: 'w-full px-3.5 py-2.5 min-h-[46px] text-sm font-semibold bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl',
                }) +
                '<div id="tripMatchedLocSlot">' +
                  (matchedLoc && H.safeHttpUrl(matchedLoc.mapsUrl)
                    ? '<a href="' + H.escAttr(H.safeHttpUrl(matchedLoc.mapsUrl)) + '" target="_blank" rel="noopener noreferrer" class="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-400 underline">' +
                        icons.mapPin('w-3.5 h-3.5') + '<span>موقع العميل المسجل على الخريطة</span>' +
                      '</a>'
                    : '') +
                '</div>' +
              '</div>' +

              '<div class="block bg-white dark:bg-[#161214] border-2 border-amber-500 dark:border-amber-400 rounded-2xl p-3 text-sm font-extrabold space-y-1.5">' +
                '<span class="block text-amber-800 dark:text-amber-300">المكان / خط السير *</span>' +
                H.renderSmartSuggestionInput({
                  field: 'trip:place',
                  value: tripState.place,
                  suggestions: ctx.savedPlaces,
                  inputType: 'text',
                  placeholder: 'مثال: طنطا / المنصورة...',
                  inputClass: 'w-full px-3.5 py-2.5 min-h-[46px] text-sm font-semibold bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl',
                }) +
              '</div>' +

              '<div class="block bg-white dark:bg-[#161214] border-2 border-[#6b102e]/50 rounded-2xl p-3 text-sm font-extrabold space-y-1.5">' +
                '<span class="text-[#6b102e] dark:text-amber-300">قيمة بدل السفر المقررة</span>' +
                '<input type="text" readonly value="' + H.escAttr(H.formatMoney(ctx.allowance)) + '" class="w-full px-3.5 py-2.5 min-h-[46px] text-sm font-mono-tabular font-extrabold bg-[#FDF2F6] dark:bg-[#2C141E] border border-[#6b102e]/25 rounded-xl text-[#6b102e] dark:text-amber-300" />' +
              '</div>' +
            '</div>' +

            '<button type="submit" ' + (tripState.submitting || isDuplicate ? 'disabled ' : '') +
              'class="px-5 py-3 text-sm font-extrabold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-40 rounded-xl inline-flex items-center gap-2">' +
              icons.save('w-4 h-4') +
              '<span>' + (tripState.submitting ? 'جاري التسجيل...' : 'تأكيد تسجيل بدل السفر') + '</span>' +
            '</button>' +
          '</form>' +
        '</section>' +
      '</div>'
    );
  }

  function bindTripFormEvents(rootEl, ctx) {
    const H = window.TagaddodApp;

    function updateClientMatchAndAutoPlace(clientVal) {
      const matched = getMatchedClientLocation(ctx, clientVal);
      const slot = document.getElementById('tripMatchedLocSlot');
      if (slot) {
        slot.innerHTML = matched && H.safeHttpUrl(matched.mapsUrl)
          ? '<a href="' + H.escAttr(H.safeHttpUrl(matched.mapsUrl)) + '" target="_blank" rel="noopener noreferrer" class="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-400 underline">' +
              H.icons.mapPin('w-3.5 h-3.5') + '<span>موقع العميل المسجل على الخريطة</span>' +
            '</a>'
          : '';
      }
      if (matched && matched.place && !tripState.place.trim()) {
        tripState.place = matched.place;
        const placeInp = rootEl.querySelector('[data-smart-input="trip:place"]');
        if (placeInp) {
          placeInp.value = matched.place;
          H.refreshSmartFieldChrome(rootEl, 'trip:place', matched.place);
        }
      }
    }

    H.bindSmartSuggestionField(rootEl, 'trip:client', function () { return tripState.client; }, function (v) {
      tripState.client = v;
      updateClientMatchAndAutoPlace(v);
    });
    H.bindSmartSuggestionField(rootEl, 'trip:place', function () { return tripState.place; }, function (v) { tripState.place = v; });

    rootEl.addEventListener('change', function (e) {
      const t = e.target;
      if (!t || !t.dataset) return;
      if (t.dataset.field === 'trip-rep') {
        tripState.repPhone = t.value;
        H.rerender();
      } else if (t.dataset.field === 'trip-date') {
        tripState.date = t.value;
        H.rerender();
      }
    });

    const form = document.getElementById('tripForm');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        if (tripState.submitting) return;
        const targetPhone = ctx.isAdmin ? (tripState.repPhone || H.normalizePhone(ctx.user.phone)) : H.normalizePhone(ctx.user.phone);
        if (!tripState.date || !tripState.place.trim() || !tripState.client.trim()) {
          ctx.onToast('أكمل التاريخ والمكان واسم العميل أولاً.', 'warning');
          return;
        }
        if (findDuplicateTrip(H, ctx, targetPhone, tripState.date)) {
          ctx.onToast('يوجد بدل سفر مسجل لنفس التاريخ بالفعل!', 'error', 5000);
          return;
        }
        ctx.onEnqueueTrip({
          date: tripState.date,
          place: tripState.place.trim(),
          client: tripState.client.trim(),
          repPhone: targetPhone,
        });
        tripState.place = '';
        tripState.client = '';
      });
    }
  }

  // =========================================================================
  // 4. يوم عمل إضافي (ExtraDayFormView)
  // =========================================================================
  const extraState = {
    repPhone: '',
    date: '',
    reason: '',
    proofFile: null, // { dataUrl, name, type }
    checking: false,
  };

  function findDuplicateExtra(H, ctx, targetPhone, date) {
    const norm = H.normalizePhone(targetPhone);
    const targetDate = String(date || '').trim();
    const inQueue = (ctx.currentUserQueue || []).some(function (q) {
      return (
        q.action === 'add_extra_day' &&
        (q.status === 'queued' || q.status === 'failed') &&
        H.normalizePhone(q.payload.repPhone || (ctx.user && ctx.user.phone)) === norm &&
        String(q.payload.date || '').trim() === targetDate
      );
    });
    if (inQueue) return true;
    return (ctx.extraDays || []).some(function (ex) {
      return H.normalizePhone(ex.ownerPhone) === norm &&
        String(ex.date || '').trim() === targetDate;
    });
  }

  function renderExtraDayFormView(ctx) {
    const H = window.TagaddodApp;
    const icons = H.icons;
    if (!extraState.date) extraState.date = H.getTodayDateString();
    if (!extraState.repPhone && ctx.user) extraState.repPhone = H.normalizePhone(ctx.user.phone);
    const activePhone = ctx.isAdmin ? (extraState.repPhone || H.normalizePhone(ctx.user.phone)) : H.normalizePhone(ctx.user.phone);
    const isDuplicate = findDuplicateExtra(H, ctx, activePhone, extraState.date);

    return (
      '<div class="space-y-6">' +
        '<header class="relative overflow-hidden rounded-2xl p-4 sm:p-5 border border-amber-400/35 bg-gradient-to-l from-[#3E2407] via-[#261504] to-[#160B02] text-white shadow-sm">' +
          '<img src="./assets/images/extra_shift_overtime_1796759442898.jpg" alt="" class="absolute inset-0 w-full h-full object-cover opacity-20 mix-blend-luminosity pointer-events-none" />' +
          '<div class="relative z-10 flex items-center gap-3">' +
            '<span class="w-11 h-11 rounded-2xl bg-white/10 ring-1 ring-amber-400/40 text-amber-300 flex items-center justify-center shrink-0">' +
              icons.extraShift('w-5 h-5') +
            '</span>' +
            '<div>' +
              '<span class="inline-block text-[10px] font-bold tracking-wide text-amber-300 bg-white/10 px-2 py-0.5 rounded-full mb-1">اعتماد الإدارة</span>' +
              '<h1 class="text-lg sm:text-xl font-extrabold">تسجيل يوم عمل إضافي</h1>' +
              '<p class="text-xs text-white/80 mt-0.5">يُسمح بيوم إضافي واحد فقط لكل تاريخ، ويمكنك تسجيل تواريخ مختلفة في نفس اليوم.</p>' +
            '</div>' +
          '</div>' +
        '</header>' +

        '<section class="bg-[#EDF2F7] dark:bg-[#0D0A0B] border-2 border-amber-500 dark:border-amber-400 rounded-2xl p-3 sm:p-5 space-y-4">' +
          (isDuplicate
            ? '<div class="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-300 dark:border-red-800 text-red-700 dark:text-red-300 text-xs sm:text-sm font-bold flex items-center gap-2">' +
                icons.alertTriangle('w-4 h-4 shrink-0') +
                '<span>تم تسجيل يوم عمل إضافي لهذا التاريخ (' + H.esc(extraState.date) + ') بالفعل. لا يمكن تسجيل نفس اليوم مرتين.</span>' +
              '</div>'
            : '') +

          '<form id="extraDayForm" data-enter-next="true" class="space-y-4">' +
            '<div class="grid grid-cols-1 md:grid-cols-2 gap-3">' +
              (ctx.isAdmin
                ? '<label class="block bg-white dark:bg-[#161214] border-2 border-indigo-500 dark:border-indigo-400 rounded-2xl p-3 text-sm font-extrabold space-y-1.5">' +
                    '<span class="text-indigo-800 dark:text-indigo-300">المندوب</span>' +
                    '<select data-field="extra-rep" class="w-full px-3.5 py-2.5 min-h-[46px] text-sm font-semibold bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl">' +
                      (ctx.accounts || []).map(function (acc) {
                        const ph = H.normalizePhone(acc.phone);
                        return '<option value="' + H.escAttr(ph) + '"' + (ph === activePhone ? ' selected' : '') + '>' + H.esc(acc.name) + ' (' + H.esc(ph) + ')</option>';
                      }).join('') +
                    '</select>' +
                  '</label>'
                : '') +

              '<label class="block bg-white dark:bg-[#161214] border-2 border-amber-500 dark:border-amber-400 rounded-2xl p-3 text-sm font-extrabold space-y-1.5">' +
                '<span class="text-amber-800 dark:text-amber-300">تاريخ اليوم الإضافي *</span>' +
                '<input type="date" data-field="extra-date" value="' + H.escAttr(extraState.date) + '" required class="w-full px-3.5 py-2.5 min-h-[46px] text-sm font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl" />' +
              '</label>' +

              '<label class="block bg-white dark:bg-[#161214] border-2 border-emerald-600 dark:border-emerald-400 rounded-2xl p-3 text-sm font-extrabold space-y-1.5 md:col-span-2">' +
                '<span class="text-emerald-800 dark:text-emerald-300">سبب العمل الإضافي / الملاحظات *</span>' +
                '<textarea rows="3" data-field="extra-reason" placeholder="اكتب تفاصيل العمل أو التكليف..." required class="w-full px-3.5 py-2.5 text-sm font-semibold bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl">' + H.esc(extraState.reason) + '</textarea>' +
              '</label>' +

              '<div class="block bg-white dark:bg-[#161214] border-2 border-teal-600 dark:border-teal-400 rounded-2xl p-3 text-sm font-extrabold space-y-2 md:col-span-2">' +
                '<span class="block text-teal-800 dark:text-teal-300">صورة إثبات (اختياري)</span>' +
                H.renderCompactPhotoPicker({
                  pickerId: 'extra-proof',
                  photos: extraState.proofFile ? [extraState.proofFile] : [],
                  multiple: false,
                  label: 'إرفاق صورة إثبات',
                }) +
              '</div>' +
            '</div>' +

            '<button type="submit" ' + (extraState.checking || isDuplicate ? 'disabled ' : '') +
              'class="px-5 py-3 text-sm font-extrabold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-40 rounded-xl inline-flex items-center gap-2">' +
              icons.save('w-4 h-4') +
              '<span>' + (extraState.checking ? 'جاري التحقق والتسجيل...' : 'إرسال طلب اليوم الإضافي') + '</span>' +
            '</button>' +
          '</form>' +
        '</section>' +
      '</div>'
    );
  }

  function bindExtraDayFormEvents(rootEl, ctx) {
    const H = window.TagaddodApp;
    H.bindCompactPhotoPicker(rootEl, 'extra-proof', function () { return extraState.proofFile ? [extraState.proofFile] : []; }, function (list) {
      extraState.proofFile = list[0] || null;
    });

    rootEl.addEventListener('input', function (e) {
      const t = e.target;
      if (t && t.dataset && t.dataset.field === 'extra-reason') extraState.reason = t.value;
    });

    rootEl.addEventListener('change', function (e) {
      const t = e.target;
      if (!t || !t.dataset) return;
      if (t.dataset.field === 'extra-rep') { extraState.repPhone = t.value; H.rerender(); }
      if (t.dataset.field === 'extra-date') { extraState.date = t.value; H.rerender(); }
    });

    const form = document.getElementById('extraDayForm');
    if (form) {
      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        if (extraState.checking) return;
        const targetPhone = ctx.isAdmin ? (extraState.repPhone || H.normalizePhone(ctx.user.phone)) : H.normalizePhone(ctx.user.phone);
        const cleanDate = String(extraState.date || '').trim();
        const cleanReason = extraState.reason.trim();
        if (!cleanDate || !cleanReason) {
          ctx.onToast('أكمل التاريخ وسبب العمل الإضافي أولاً.', 'warning');
          return;
        }
        if (findDuplicateExtra(H, ctx, targetPhone, cleanDate)) {
          ctx.onToast('تم تسجيل يوم إضافي لهذا التاريخ بالفعل!', 'error', 5000);
          return;
        }

        // تحقق مباشر على Google Sheets لمنع التسجيل المكرر لنفس التاريخ من جلسة سابقة
        if (navigator.onLine && ctx.onFetchAllExtraDays) {
          extraState.checking = true;
          H.rerender();
          try {
            const remoteRows = await ctx.onFetchAllExtraDays(cleanDate, cleanDate);
            const foundRemote = (remoteRows || []).some(function (ex) {
              return H.normalizePhone(ex.ownerPhone) === targetPhone && String(ex.date || '').trim() === cleanDate;
            });
            if (foundRemote) {
              ctx.onToast('يوجد يوم عمل إضافي مسجل لهذا التاريخ على Google Sheets بالفعل.', 'error', 6000);
              return;
            }
          } catch {
            // في حال ضعف الشبكة يعتمد على التحقق المحلي ثم الحماية في الطابور والخادم
          } finally {
            extraState.checking = false;
            H.rerender();
          }
        }

        ctx.onEnqueueExtraDay({
          date: cleanDate,
          reason: cleanReason,
          repPhone: targetPhone,
          proofData: extraState.proofFile ? extraState.proofFile.dataUrl : '',
          proofName: extraState.proofFile ? extraState.proofFile.name : '',
          proofType: extraState.proofFile ? extraState.proofFile.type : '',
        });
        extraState.reason = '';
        extraState.proofFile = null;
      });
    }
  }

  // =========================================================================
  // 5. مواقع العملاء (LocationsView)
  // =========================================================================
  const locState = {
    clientName: '',
    place: '',
    mapsUrl: '',
    lat: '',
    lng: '',
    notes: '',
    search: '',
    gpsLoading: false,
    permStatus: 'prompt',
    shareTarget: null, // ClientLocation
  };

  function renderLocationsView(ctx) {
    const H = window.TagaddodApp;
    const icons = H.icons;
    const allLocs = [].concat(ctx.queuedLocations || [], ctx.clientLocations || []);
    const q = normalizeText(locState.search);
    const filtered = !q
      ? allLocs
      : allLocs.filter(function (loc) {
          return (
            normalizeText(loc.clientName).includes(q) ||
            normalizeText(loc.place).includes(q) ||
            normalizeText(loc.notes).includes(q)
          );
        });

    return (
      '<div class="space-y-6">' +
        '<header class="relative overflow-hidden rounded-2xl p-4 sm:p-5 border border-teal-400/35 bg-gradient-to-l from-[#0C3536] via-[#082526] to-[#051818] text-white shadow-sm">' +
          '<img src="./assets/images/client_gps_pin_1796759442003.jpg" alt="" class="absolute inset-0 w-full h-full object-cover opacity-20 mix-blend-luminosity pointer-events-none" />' +
          '<div class="relative z-10 flex items-center justify-between gap-3">' +
            '<div class="flex items-center gap-3">' +
              '<span class="w-11 h-11 rounded-2xl bg-white/10 ring-1 ring-amber-400/40 text-amber-300 flex items-center justify-center shrink-0">' +
                icons.clientGps('w-5 h-5') +
              '</span>' +
              '<div>' +
                '<span class="inline-block text-[10px] font-bold tracking-wide text-teal-200 bg-white/10 px-2 py-0.5 rounded-full mb-1">دليل المواقع الجغرافية</span>' +
                '<h1 class="text-lg sm:text-xl font-extrabold">مواقع العملاء (GPS)</h1>' +
                '<p class="text-xs text-white/80 mt-0.5">احفظ إحداثيات وروابط العملاء لسهولة الوصول والمشاركة مع المناديب.</p>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</header>' +

        '<section class="bg-[#EDF2F7] dark:bg-[#0D0A0B] border-2 border-teal-600 dark:border-teal-400 rounded-2xl p-3 sm:p-5 space-y-4">' +
          '<div class="flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] rounded-xl p-3">' +
            '<p class="text-xs font-bold text-[#5E554F] dark:text-[#B5ABA3]">التقط موقعك الحالي تلقائياً أو الصق رابط خرائط جوجل.</p>' +
            '<button type="button" data-action="loc-capture-gps" ' + (locState.gpsLoading ? 'disabled ' : '') +
              'class="px-3.5 py-2 text-xs font-extrabold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-xl inline-flex items-center gap-1.5">' +
              icons.mapPin('w-3.5 h-3.5') +
              '<span>' + (locState.gpsLoading ? 'جاري الالتقاط...' : 'التقاط موقعي الحالي (GPS)') + '</span>' +
            '</button>' +
          '</div>' +

          '<form id="locationForm" data-enter-next="true" class="space-y-3">' +
            '<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">' +
              '<div class="block bg-white dark:bg-[#161214] border-2 border-emerald-600 rounded-2xl p-3 text-sm font-extrabold space-y-1.5">' +
                '<span class="block text-emerald-800 dark:text-emerald-300">اسم العميل *</span>' +
                H.renderSmartSuggestionInput({
                  field: 'loc:client',
                  value: locState.clientName,
                  suggestions: ctx.savedClients,
                  inputType: 'text',
                  placeholder: 'مثال: مطعم البركة',
                  inputClass: 'w-full px-3 py-2 text-sm font-semibold bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl',
                }) +
              '</div>' +
              '<div class="block bg-white dark:bg-[#161214] border-2 border-blue-500 rounded-2xl p-3 text-sm font-extrabold space-y-1.5">' +
                '<span class="block text-blue-800 dark:text-blue-300">المنطقة / المكان</span>' +
                H.renderSmartSuggestionInput({
                  field: 'loc:place',
                  value: locState.place,
                  suggestions: ctx.savedPlaces,
                  inputType: 'text',
                  placeholder: 'المدينة أو الحي',
                  inputClass: 'w-full px-3 py-2 text-sm font-semibold bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl',
                }) +
              '</div>' +
              '<label class="block bg-white dark:bg-[#161214] border-2 border-teal-500 rounded-2xl p-3 text-sm font-extrabold space-y-1.5">' +
                '<span class="text-teal-800 dark:text-teal-300">رابط خرائط جوجل (Google Maps) *</span>' +
                '<input type="url" dir="ltr" data-field="loc-url" value="' + H.escAttr(locState.mapsUrl) + '" placeholder="https://maps.google.com/?q=..." required class="w-full px-3 py-2 text-sm bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl" />' +
              '</label>' +
              '<label class="block bg-white dark:bg-[#161214] border-2 border-stone-400 rounded-2xl p-3 text-sm font-extrabold space-y-1.5">' +
                '<span>ملاحظات الوصول</span>' +
                '<input type="text" data-field="loc-notes" value="' + H.escAttr(locState.notes) + '" placeholder="بجوار..." class="w-full px-3 py-2 text-sm font-semibold bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl" />' +
              '</label>' +
            '</div>' +
            '<button type="submit" class="px-5 py-3 text-sm font-extrabold text-white bg-teal-700 hover:bg-teal-800 rounded-xl inline-flex items-center gap-2">' +
              icons.save('w-4 h-4') + '<span>حفظ موقع العميل</span>' +
            '</button>' +
          '</form>' +
        '</section>' +

        // البحث وقائمة المواقع
        '<section class="bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] rounded-2xl p-4 sm:p-5 space-y-4">' +
          '<div class="flex flex-wrap items-center justify-between gap-3">' +
            '<h2 class="text-base font-extrabold">المواقع المسجلة (' + filtered.length + ')</h2>' +
            '<div class="flex items-center gap-2 w-full sm:w-72">' +
              '<input type="search" data-field="loc-search" value="' + H.escAttr(locState.search) + '" placeholder="ابحث باسم العميل أو المنطقة..." class="w-full px-3 py-2 text-sm bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl" />' +
            '</div>' +
          '</div>' +

          '<div class="space-y-2.5">' +
            (filtered.length === 0
              ? '<p class="text-center py-6 text-xs text-[#6B625C]">لا توجد مواقع مطابقة.</p>'
              : filtered.map(function (loc) {
                  const safeUrl = H.safeHttpUrl(loc.mapsUrl);
                  return (
                    '<article class="rounded-xl p-3 bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#2C2428] flex flex-wrap items-center justify-between gap-2">' +
                      '<div class="min-w-0">' +
                        '<p class="text-sm font-extrabold">' + H.esc(loc.clientName) + (loc.place ? ' · <span class="text-teal-700 dark:text-teal-300">' + H.esc(loc.place) + '</span>' : '') + '</p>' +
                        (loc.notes ? '<p class="text-xs text-[#6B625C] dark:text-[#A89E96]">' + H.esc(loc.notes) + '</p>' : '') +
                        (loc.isLocalQueue ? '<span class="inline-block mt-1 px-2 py-0.5 text-[10px] font-bold bg-amber-100 text-amber-800 rounded">قيد الإرسال</span>' : '') +
                      '</div>' +
                      '<div class="flex items-center gap-1.5">' +
                        (safeUrl
                          ? '<a href="' + H.escAttr(safeUrl) + '" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 text-xs font-bold text-white bg-teal-700 rounded-lg inline-flex items-center gap-1">' +
                              icons.externalLink('w-3.5 h-3.5') + '<span>فتح</span>' +
                            '</a>' +
                            '<button type="button" data-action="loc-share" data-id="' + H.escAttr(loc.id) + '" class="px-2.5 py-1.5 text-xs font-bold border border-[#DDD4CA] dark:border-[#3A3035] rounded-lg inline-flex items-center gap-1">' +
                              icons.share('w-3.5 h-3.5') + '<span>مشاركة</span>' +
                            '</button>'
                          : '') +
                        (!loc.isLocalQueue && (ctx.isAdmin || H.normalizePhone(loc.ownerPhone) === H.normalizePhone(ctx.user && ctx.user.phone))
                          ? '<button type="button" data-action="loc-delete" data-id="' + H.escAttr(loc.id) + '" class="p-1.5 text-red-600 hover:bg-red-50 rounded-lg">' + icons.trash('w-4 h-4') + '</button>'
                          : '') +
                      '</div>' +
                    '</article>'
                  );
                }).join('')) +
          '</div>' +
        '</section>' +
      '</div>'
    );
  }

  function bindLocationsEvents(rootEl, ctx) {
    const H = window.TagaddodApp;
    H.bindSmartSuggestionField(rootEl, 'loc:client', function () { return locState.clientName; }, function (v) { locState.clientName = v; });
    H.bindSmartSuggestionField(rootEl, 'loc:place', function () { return locState.place; }, function (v) { locState.place = v; });

    rootEl.addEventListener('input', function (e) {
      const t = e.target;
      if (!t || !t.dataset) return;
      if (t.dataset.field === 'loc-url') locState.mapsUrl = t.value;
      if (t.dataset.field === 'loc-notes') locState.notes = t.value;
      if (t.dataset.field === 'loc-search') {
        locState.search = t.value;
        H.rerenderKeepingFocus();
      }
    });

    rootEl.addEventListener('click', async function (e) {
      const btn = e.target.closest ? e.target.closest('[data-action]') : null;
      if (!btn) return;
      const action = btn.dataset.action;

      if (action === 'loc-capture-gps') {
        locState.gpsLoading = true;
        H.rerender();
        try {
          const coords = await H.getCurrentGpsCoordinates();
          locState.lat = String(coords.lat);
          locState.lng = String(coords.lng);
          locState.mapsUrl = 'https://www.google.com/maps?q=' + coords.lat + ',' + coords.lng;
          ctx.onToast('تم التقاط الإحداثيات بنجاح.', 'success');
        } catch (err) {
          ctx.onToast((err && err.message) || 'تعذر تحديد الموقع.', 'error', 6000);
        } finally {
          locState.gpsLoading = false;
          H.rerender();
        }
        return;
      }

      if (action === 'loc-share') {
        const all = [].concat(ctx.queuedLocations || [], ctx.clientLocations || []);
        const loc = all.find(function (l) { return l.id === btn.dataset.id; });
        if (!loc) return;
        const text = 'موقع العميل: ' + loc.clientName + (loc.place ? '\nالمنطقة: ' + loc.place : '') + '\nالرابط: ' + loc.mapsUrl;
        await ctx.onShareText('موقع العميل — ' + loc.clientName, text);
        return;
      }

      if (action === 'loc-delete') {
        if (!confirm('حذف موقع العميل نهائياً؟')) return;
        await ctx.onDeleteLocation(btn.dataset.id);
      }
    });

    const form = document.getElementById('locationForm');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        if (!locState.clientName.trim() || !/^https?:\/\//i.test(locState.mapsUrl.trim())) {
          ctx.onToast('أدخل اسم العميل ورابط خرائط صحيح.', 'warning');
          return;
        }
        ctx.onEnqueueLocation({
          clientName: locState.clientName.trim(),
          place: locState.place.trim(),
          mapsUrl: locState.mapsUrl.trim(),
          lat: locState.lat,
          lng: locState.lng,
          notes: locState.notes.trim(),
        });
        locState.clientName = '';
        locState.place = '';
        locState.mapsUrl = '';
        locState.lat = '';
        locState.lng = '';
        locState.notes = '';
      });
    }
  }

  // =========================================================================
  // 6. تسوية العهدة (SettlementView)
  // =========================================================================
  const settState = {
    repPhone: '',
    date: '',
    priorBalance: '',
    receivedToday: '',
    gratuity: '',
    notes: '',
    expenses: [{ label: '', amount: '' }],
    sharing: false,
  };

  function computeSettTotals() {
    const prior = Number(settState.priorBalance || 0);
    const recv = Number(settState.receivedToday || 0);
    const grat = Number(settState.gratuity || 0);
    const expSum = settState.expenses.reduce(function (s, e) { return s + (Number(e.amount) || 0); }, 0);
    const totalAvail = prior + recv;
    const totalSpent = expSum + grat;
    return {
      prior: prior,
      recv: recv,
      grat: grat,
      expSum: expSum,
      totalAvail: totalAvail,
      totalSpent: totalSpent,
      remaining: totalAvail - totalSpent,
    };
  }

  function updateSettLiveSummary() {
    const H = window.TagaddodApp;
    const box = document.getElementById('settLiveSummary');
    if (!box) return;
    const t = computeSettTotals();
    box.innerHTML =
      '<div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">' +
        '<div class="p-2.5 rounded-xl bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428]">' +
          '<span class="block text-[11px] text-[#7A6F67]">إجمالي العهدة المتاحة</span>' +
          '<strong class="text-sm font-extrabold font-mono-tabular">' + H.formatMoney(t.totalAvail) + '</strong>' +
        '</div>' +
        '<div class="p-2.5 rounded-xl bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428]">' +
          '<span class="block text-[11px] text-[#7A6F67]">إجمالي المصروفات</span>' +
          '<strong class="text-sm font-extrabold font-mono-tabular">' + H.formatMoney(t.expSum) + '</strong>' +
        '</div>' +
        '<div class="p-2.5 rounded-xl bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428]">' +
          '<span class="block text-[11px] text-[#7A6F67]">إجمالي المنصرف (+إكرامية)</span>' +
          '<strong class="text-sm font-extrabold font-mono-tabular text-red-600">' + H.formatMoney(t.totalSpent) + '</strong>' +
        '</div>' +
        '<div class="p-2.5 rounded-xl ' + (t.remaining >= 0 ? 'bg-emerald-50/70 border-emerald-400' : 'bg-red-50/70 border-red-400') + ' border">' +
          '<span class="block text-[11px]">' + (t.remaining >= 0 ? 'المتبقي بالعهدة' : 'العجز / المستحق للمندوب') + '</span>' +
          '<strong class="text-sm font-extrabold font-mono-tabular">' + H.formatMoney(Math.abs(t.remaining)) + '</strong>' +
        '</div>' +
      '</div>';
  }

  function renderSettlementView(ctx) {
    const H = window.TagaddodApp;
    const icons = H.icons;
    if (!settState.date) settState.date = H.getTodayDateString();
    if (!settState.repPhone && ctx.user) settState.repPhone = H.normalizePhone(ctx.user.phone);
    const activeRepPhone = ctx.isAdmin ? (settState.repPhone || H.normalizePhone(ctx.user.phone)) : H.normalizePhone(ctx.user.phone);
    const combined = [].concat(ctx.queuedSettlements || [], ctx.settlements || []);

    return (
      '<div class="space-y-6">' +
        '<header class="relative overflow-hidden rounded-2xl p-4 sm:p-5 border border-[#881337]/35 bg-gradient-to-l from-[#3F0A1B] via-[#280611] to-[#160409] text-white shadow-sm">' +
          '<img src="./assets/images/cash_custody_settlement_1796759443640.jpg" alt="" class="absolute inset-0 w-full h-full object-cover opacity-20 mix-blend-luminosity pointer-events-none" />' +
          '<div class="relative z-10 flex items-center gap-3">' +
            '<span class="w-11 h-11 rounded-2xl bg-white/10 ring-1 ring-amber-400/40 text-amber-300 flex items-center justify-center shrink-0">' +
              icons.settlementWallet('w-5 h-5') +
            '</span>' +
            '<div>' +
              '<span class="inline-block text-[10px] font-bold tracking-wide text-amber-300 bg-white/10 px-2 py-0.5 rounded-full mb-1">الإقفال المالي</span>' +
              '<h1 class="text-lg sm:text-xl font-extrabold">تسوية العهدة اليومية</h1>' +
              '<p class="text-xs text-white/80 mt-0.5">احسب مصروفاتك اليومية والرصيد المتبقي وشارك صورة التسوية المعتمدة.</p>' +
            '</div>' +
          '</div>' +
        '</header>' +

        '<section class="bg-[#EDF2F7] dark:bg-[#0D0A0B] border-2 border-[#6b102e] dark:border-amber-400 rounded-2xl p-3 sm:p-5 space-y-4">' +
          '<form id="settlementForm" data-enter-next="true" class="space-y-4">' +
            '<div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">' +
              (ctx.isAdmin
                ? '<label class="block bg-white dark:bg-[#161214] border-2 border-indigo-500 rounded-2xl p-3 text-sm font-extrabold space-y-1.5">' +
                    '<span class="text-indigo-800 dark:text-indigo-300">المندوب</span>' +
                    '<select data-field="sett-rep" class="w-full px-3 py-2 text-sm font-semibold bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl">' +
                      (ctx.accounts || []).map(function (acc) {
                        const ph = H.normalizePhone(acc.phone);
                        return '<option value="' + H.escAttr(ph) + '"' + (ph === activeRepPhone ? ' selected' : '') + '>' + H.esc(acc.name) + '</option>';
                      }).join('') +
                    '</select>' +
                  '</label>'
                : '') +

              '<label class="block bg-white dark:bg-[#161214] border-2 border-blue-500 rounded-2xl p-3 text-sm font-extrabold space-y-1.5">' +
                '<span class="text-blue-800 dark:text-blue-300">التاريخ *</span>' +
                '<input type="date" data-field="sett-date" value="' + H.escAttr(settState.date) + '" required class="w-full px-3 py-2 text-sm font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl" />' +
              '</label>' +
              '<label class="block bg-white dark:bg-[#161214] border-2 border-amber-500 rounded-2xl p-3 text-sm font-extrabold space-y-1.5">' +
                '<span class="text-amber-800 dark:text-amber-300">رصيد سابق (ج.م)</span>' +
                '<input type="number" step="0.5" data-field="sett-prior" value="' + H.escAttr(settState.priorBalance) + '" placeholder="0" class="w-full px-3 py-2 text-sm font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl" />' +
              '</label>' +
              '<label class="block bg-white dark:bg-[#161214] border-2 border-emerald-600 rounded-2xl p-3 text-sm font-extrabold space-y-1.5">' +
                '<span class="text-emerald-800 dark:text-emerald-300">مستلم اليوم (ج.م)</span>' +
                '<input type="number" min="0" step="0.5" data-field="sett-received" value="' + H.escAttr(settState.receivedToday) + '" placeholder="0" class="w-full px-3 py-2 text-sm font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl" />' +
              '</label>' +
            '</div>' +

            '<div class="bg-white dark:bg-[#161214] border-2 border-[#6b102e]/50 rounded-2xl p-3 sm:p-4 space-y-3">' +
              '<div class="flex items-center justify-between gap-2">' +
                '<h2 class="text-sm font-extrabold">بنود المصروفات</h2>' +
                '<button type="button" data-action="sett-add-exp" class="px-3 py-1.5 text-xs font-bold text-white bg-[#6b102e] rounded-xl inline-flex items-center gap-1">' +
                  icons.plus('w-3.5 h-3.5') + '<span>إضافة بند مصروف</span>' +
                '</button>' +
              '</div>' +
              '<div class="space-y-2.5">' +
                settState.expenses.map(function (exp, idx) {
                  return (
                    '<div class="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center p-2.5 rounded-xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#2C2428]">' +
                      '<div class="sm:col-span-6">' +
                        H.renderSmartSuggestionInput({
                          field: 'settlement:label:' + idx,
                          value: exp.label,
                          suggestions: ctx.savedLabels,
                          inputType: 'text',
                          placeholder: 'بيان المصروف (سولار / كارتة / بسكول...)',
                          inputClass: 'w-full px-3 py-2 text-sm font-semibold bg-white dark:bg-[#161214] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl',
                        }) +
                      '</div>' +
                      '<div class="sm:col-span-4">' +
                        '<input type="number" min="0" step="0.5" data-sett-exp="' + idx + '" value="' + H.escAttr(exp.amount) + '" placeholder="المبلغ (ج.م)" class="w-full px-3 py-2 text-sm font-mono-tabular bg-white dark:bg-[#161214] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl" />' +
                      '</div>' +
                      '<div class="sm:col-span-2 text-end">' +
                        (settState.expenses.length > 1
                          ? '<button type="button" data-action="sett-remove-exp" data-idx="' + idx + '" class="px-2.5 py-1.5 text-xs font-bold text-red-600">حذف</button>'
                          : '') +
                      '</div>' +
                    '</div>'
                  );
                }).join('') +
              '</div>' +

              '<div class="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">' +
                '<label class="block text-xs font-extrabold space-y-1">' +
                  '<span>الإكرامية (ج.م)</span>' +
                  '<input type="number" min="0" step="1" data-field="sett-gratuity" value="' + H.escAttr(settState.gratuity) + '" placeholder="0" class="w-full px-3 py-2 text-sm font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl" />' +
                '</label>' +
                '<label class="block text-xs font-extrabold space-y-1">' +
                  '<span>ملاحظات</span>' +
                  '<input type="text" data-field="sett-notes" value="' + H.escAttr(settState.notes) + '" placeholder="اختياري..." class="w-full px-3 py-2 text-sm bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl" />' +
                '</label>' +
              '</div>' +
            '</div>' +

            '<div id="settLiveSummary"></div>' +

            '<div class="flex flex-wrap items-center gap-2.5">' +
              '<button type="submit" class="px-5 py-3 text-sm font-extrabold text-white bg-[#6b102e] hover:bg-[#881337] rounded-xl inline-flex items-center gap-2">' +
                icons.save('w-4 h-4') + '<span>حفظ تسوية العهدة</span>' +
              '</button>' +
              '<button type="button" data-action="sett-share-image" ' + (settState.sharing ? 'disabled ' : '') +
                'class="px-4 py-3 text-sm font-bold border-2 border-emerald-600 text-emerald-700 dark:text-emerald-300 bg-white dark:bg-[#161214] rounded-xl inline-flex items-center gap-1.5">' +
                icons.image('w-4 h-4') +
                '<span>' + (settState.sharing ? 'جاري التجهيز...' : 'مشاركة صورة التسوية') + '</span>' +
              '</button>' +
            '</div>' +
          '</form>' +
        '</section>' +

        '<section class="bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] rounded-2xl p-4 sm:p-5 space-y-3">' +
          '<h2 class="text-sm font-extrabold">آخر تسويات العهدة (' + Math.min(10, combined.length) + ')</h2>' +
          (combined.length === 0
            ? '<p class="text-center py-6 text-xs text-[#6B625C]">لا توجد تسويات مسجلة بعد.</p>'
            : '<div class="space-y-2">' +
                combined.slice(0, 10).map(function (st) {
                  return (
                    '<div class="p-3 rounded-xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#2C2428] flex flex-wrap items-center justify-between gap-2">' +
                      '<div>' +
                        '<p class="text-xs font-extrabold">' + H.esc(st.repName || '-') + ' · <span class="font-mono-tabular">' + H.esc(st.date) + '</span></p>' +
                        '<p class="text-[11px] font-mono-tabular text-[#6B625C]">' +
                          'مستلم: ' + H.formatMoney(st.receivedToday) + ' · مصروف: ' + H.formatMoney(st.totalExpenses) + ' · متبقي: ' + H.formatMoney(st.remaining) +
                        '</p>' +
                      '</div>' +
                      (st.isLocalQueue ? '<span class="px-2 py-0.5 text-[10px] font-bold bg-amber-100 text-amber-800 rounded">قيد الإرسال</span>' : '') +
                    '</div>'
                  );
                }).join('') +
              '</div>') +
        '</section>' +
      '</div>'
    );
  }

  function bindSettlementEvents(rootEl, ctx) {
    const H = window.TagaddodApp;
    updateSettLiveSummary();

    settState.expenses.forEach(function (exp, idx) {
      H.bindSmartSuggestionField(rootEl, 'settlement:label:' + idx, function () { return exp.label; }, function (v) { exp.label = v; }, 'settlement:label');
    });

    rootEl.addEventListener('input', function (e) {
      const t = e.target;
      if (!t || !t.dataset) return;
      if (t.dataset.field === 'sett-date') { settState.date = t.value; return; }
      if (t.dataset.field === 'sett-prior') { settState.priorBalance = t.value; updateSettLiveSummary(); return; }
      if (t.dataset.field === 'sett-received') { settState.receivedToday = t.value; updateSettLiveSummary(); return; }
      if (t.dataset.field === 'sett-gratuity') { settState.gratuity = t.value; updateSettLiveSummary(); return; }
      if (t.dataset.field === 'sett-notes') { settState.notes = t.value; return; }
      if (t.dataset.settExp !== undefined) {
        const i = Number(t.dataset.settExp);
        if (settState.expenses[i]) {
          settState.expenses[i].amount = t.value;
          updateSettLiveSummary();
        }
      }
    });

    rootEl.addEventListener('change', function (e) {
      if (e.target && e.target.dataset && e.target.dataset.field === 'sett-rep') {
        settState.repPhone = e.target.value;
      }
    });

    rootEl.addEventListener('click', async function (e) {
      const btn = e.target.closest ? e.target.closest('[data-action]') : null;
      if (!btn) return;
      const action = btn.dataset.action;

      if (action === 'sett-add-exp') {
        settState.expenses.push({ label: '', amount: '' });
        H.rerender();
        return;
      }
      if (action === 'sett-remove-exp') {
        settState.expenses.splice(Number(btn.dataset.idx), 1);
        H.rerender();
        return;
      }
      if (action === 'sett-share-image') {
        if (settState.sharing) return;
        settState.sharing = true;
        H.rerender();
        try {
          const repPhone = ctx.isAdmin ? (settState.repPhone || H.normalizePhone(ctx.user.phone)) : H.normalizePhone(ctx.user.phone);
          const repAcc = (ctx.accounts || []).find(function (a) { return H.normalizePhone(a.phone) === repPhone; });
          const cleanExp = settState.expenses
            .filter(function (ex) { return ex.label.trim() || Number(ex.amount) > 0; })
            .map(function (ex) { return { label: ex.label.trim() || 'مصروف', amount: Number(ex.amount) || 0 }; });
          await window.TagaddodAnalysis.generateAndShareSettlementImage({
            logoUrl: ctx.logoUrl,
            repName: (repAcc && repAcc.name) || (ctx.user && ctx.user.name) || 'المندوب',
            date: settState.date,
            priorBalance: Number(settState.priorBalance || 0),
            receivedToday: Number(settState.receivedToday || 0),
            expenses: cleanExp,
            gratuityAmount: Number(settState.gratuity || 0),
            notes: settState.notes.trim(),
          });
        } catch (err) {
          ctx.onToast((err && err.message) || 'تعذر إنشاء صورة التسوية.', 'error');
        } finally {
          settState.sharing = false;
          H.rerender();
        }
      }
    });

    const form = document.getElementById('settlementForm');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        const repPhone = ctx.isAdmin ? (settState.repPhone || H.normalizePhone(ctx.user.phone)) : H.normalizePhone(ctx.user.phone);
        const repAcc = (ctx.accounts || []).find(function (a) { return H.normalizePhone(a.phone) === repPhone; });
        const repName = (repAcc && repAcc.name) || (ctx.user && ctx.user.name) || 'المندوب';
        const cleanExp = settState.expenses
          .filter(function (ex) { return ex.label.trim() || Number(ex.amount) > 0; })
          .map(function (ex) { return { label: ex.label.trim() || 'مصروف', amount: Number(ex.amount) || 0 }; });

        ctx.onEnqueueSettlement({
          date: settState.date,
          repPhone: repPhone,
          repName: repName,
          receivedToday: Number(settState.receivedToday || 0),
          priorBalance: Number(settState.priorBalance || 0),
          gratuity: Number(settState.gratuity || 0),
          notes: settState.notes.trim(),
          expenses: cleanExp,
        });
        settState.expenses = [{ label: '', amount: '' }];
        settState.gratuity = '';
        settState.notes = '';
      });
    }
  }

  // =========================================================================
  // 7. تحرك سيارة (DispatchView - للمشرف)
  // =========================================================================
  const dispatchState = {
    date: '',
    vehicleNumber: '',
    repPhone: '',
    clientName: '',
    place: '',
    orderedQuantity: '',
    notes: '',
  };

  function getDispatchWhatsappText(H, data) {
    return [
      'أمر تحرك سيارة — مشغلي الحركة | TAGADDOD',
      'التاريخ: ' + H.formatShareDate(data.date),
      'رقم السيارة: ' + (data.vehicleNumber || '-'),
      'المندوب: ' + (data.repName || '-'),
      'العميل: ' + (data.clientName || '-'),
      'الوجهة / المكان: ' + (data.place || '-'),
      Number(data.orderedQuantity || 0) > 0 ? ('الكمية المطلوبة: ' + formatNumberEn(data.orderedQuantity) + ' كجم') : '',
      data.notes ? ('ملاحظات: ' + data.notes) : '',
    ].filter(Boolean).join('\n');
  }

  function loadDispatchStorage(key, fallback) {
    try {
      const val = JSON.parse(localStorage.getItem(key) || 'null');
      return val !== null ? val : fallback;
    } catch {
      return fallback;
    }
  }

  function renderDispatchView(ctx) {
    const H = window.TagaddodApp;
    const icons = H.icons;
    if (!dispatchState.date) dispatchState.date = H.getTodayDateString();
    const vehicles = loadDispatchStorage('tagaddod_dispatch_vehicles_v1', []);
    const history = (ctx.serverDispatches && ctx.serverDispatches.length)
      ? ctx.serverDispatches
      : loadDispatchStorage('tagaddod_dispatch_history_v1', []);

    const previewText = getDispatchWhatsappText(H, {
      date: dispatchState.date,
      vehicleNumber: dispatchState.vehicleNumber,
      repName: ((ctx.accounts || []).find(function (a) { return H.normalizePhone(a.phone) === H.normalizePhone(dispatchState.repPhone); }) || {}).name || dispatchState.repPhone,
      clientName: dispatchState.clientName,
      place: dispatchState.place,
      orderedQuantity: dispatchState.orderedQuantity,
      notes: dispatchState.notes,
    });

    return (
      '<div class="space-y-6">' +
        '<header class="relative overflow-hidden rounded-2xl p-4 sm:p-5 border border-[#881337]/35 bg-gradient-to-l from-[#410B1C] via-[#280611] to-[#160409] text-white shadow-sm">' +
          '<img src="./assets/images/telecom_dispatch_card_1796847735836.jpg" alt="" class="absolute inset-0 w-full h-full object-cover opacity-20 mix-blend-luminosity pointer-events-none" />' +
          '<div class="relative z-10 flex items-center gap-3">' +
            '<span class="w-11 h-11 rounded-2xl bg-white/10 ring-1 ring-amber-400/40 text-amber-300 flex items-center justify-center shrink-0">' +
              icons.dispatchSend('w-5 h-5') +
            '</span>' +
            '<div>' +
              '<span class="inline-block text-[10px] font-bold tracking-wide text-amber-300 bg-white/10 px-2 py-0.5 rounded-full mb-1">غرفة التشغيل والتحرك</span>' +
              '<h1 class="text-lg sm:text-xl font-extrabold">أمر تحرك سيارة</h1>' +
              '<p class="text-xs text-white/80 mt-0.5">إعداد وإرسال تحركات السيارات للمناديب عبر واتساب وحفظها في السجل.</p>' +
            '</div>' +
          '</div>' +
        '</header>' +

        '<section class="bg-[#EDF2F7] dark:bg-[#0D0A0B] border-2 border-[#6b102e] dark:border-amber-400 rounded-2xl p-3 sm:p-5 space-y-4">' +
          '<form id="dispatchForm" data-enter-next="true" class="space-y-3">' +
            '<div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">' +
              '<label class="block bg-white dark:bg-[#161214] border-2 border-blue-500 rounded-2xl p-3 text-sm font-extrabold space-y-1.5">' +
                '<span class="text-blue-800 dark:text-blue-300">التاريخ</span>' +
                '<input type="date" data-field="disp-date" value="' + H.escAttr(dispatchState.date) + '" required class="w-full px-3 py-2 text-sm font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl" />' +
              '</label>' +

              '<label class="block bg-white dark:bg-[#161214] border-2 border-amber-500 rounded-2xl p-3 text-sm font-extrabold space-y-1.5">' +
                '<span class="text-amber-800 dark:text-amber-300">رقم السيارة *</span>' +
                '<input type="text" list="dispatchVehicleList" data-field="disp-vehicle" value="' + H.escAttr(dispatchState.vehicleNumber) + '" placeholder="مثال: 1234" required class="w-full px-3 py-2 text-sm font-semibold bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl" />' +
                '<datalist id="dispatchVehicleList">' +
                  vehicles.map(function (v) { return '<option value="' + H.escAttr(v) + '"></option>'; }).join('') +
                '</datalist>' +
              '</label>' +

              '<label class="block bg-white dark:bg-[#161214] border-2 border-indigo-500 rounded-2xl p-3 text-sm font-extrabold space-y-1.5">' +
                '<span class="text-indigo-800 dark:text-indigo-300">المندوب *</span>' +
                '<select data-field="disp-rep" required class="w-full px-3 py-2 text-sm font-semibold bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl">' +
                  '<option value="">اختر المندوب...</option>' +
                  (ctx.accounts || []).map(function (acc) {
                    const ph = H.normalizePhone(acc.phone);
                    return '<option value="' + H.escAttr(ph) + '"' + (ph === H.normalizePhone(dispatchState.repPhone) ? ' selected' : '') + '>' + H.esc(acc.name) + ' (' + H.esc(ph) + ')</option>';
                  }).join('') +
                '</select>' +
              '</label>' +

              '<div class="block bg-white dark:bg-[#161214] border-2 border-emerald-600 rounded-2xl p-3 text-sm font-extrabold space-y-1.5">' +
                '<span class="block text-emerald-800 dark:text-emerald-300">العميل *</span>' +
                H.renderSmartSuggestionInput({
                  field: 'disp:client',
                  value: dispatchState.clientName,
                  suggestions: ctx.savedClients,
                  inputType: 'text',
                  placeholder: 'اسم العميل',
                  inputClass: 'w-full px-3 py-2 text-sm font-semibold bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl',
                }) +
              '</div>' +

              '<div class="block bg-white dark:bg-[#161214] border-2 border-teal-600 rounded-2xl p-3 text-sm font-extrabold space-y-1.5">' +
                '<span class="block text-teal-800 dark:text-teal-300">المنطقة / الوجهة *</span>' +
                H.renderSmartSuggestionInput({
                  field: 'disp:place',
                  value: dispatchState.place,
                  suggestions: ctx.savedPlaces,
                  inputType: 'text',
                  placeholder: 'المكان',
                  inputClass: 'w-full px-3 py-2 text-sm font-semibold bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl',
                }) +
              '</div>' +

              '<label class="block bg-white dark:bg-[#161214] border-2 border-purple-500 rounded-2xl p-3 text-sm font-extrabold space-y-1.5">' +
                '<span class="text-purple-800 dark:text-purple-300">الكمية المطلوبة (كجم)</span>' +
                '<input type="number" min="0" step="1" data-field="disp-qty" value="' + H.escAttr(dispatchState.orderedQuantity) + '" placeholder="اختياري" class="w-full px-3 py-2 text-sm font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl" />' +
              '</label>' +
            '</div>' +

            '<label class="block bg-white dark:bg-[#161214] border border-[#DDD4CA] dark:border-[#3A3035] rounded-2xl p-3 text-sm font-extrabold space-y-1.5">' +
              '<span>ملاحظات الحركة</span>' +
              '<input type="text" data-field="disp-notes" value="' + H.escAttr(dispatchState.notes) + '" placeholder="تعليمات إضافية..." class="w-full px-3 py-2 text-sm bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl" />' +
            '</label>' +

            '<div class="p-3.5 rounded-xl bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] space-y-2">' +
              '<span class="text-xs font-extrabold text-[#6b102e] dark:text-amber-300">معاينة رسالة الواتساب:</span>' +
              '<pre id="dispatchPreviewBox" class="text-xs font-mono-tabular whitespace-pre-wrap leading-relaxed text-[#3E3630] dark:text-[#D5CEC8]">' + H.esc(previewText) + '</pre>' +
            '</div>' +

            '<div class="flex flex-wrap items-center gap-2">' +
              '<button type="submit" class="px-5 py-3 text-sm font-extrabold text-white bg-[#6b102e] hover:bg-[#881337] rounded-xl inline-flex items-center gap-2">' +
                icons.save('w-4 h-4') + '<span>حفظ أمر التحرك</span>' +
              '</button>' +
              '<button type="button" data-action="disp-whatsapp" class="px-4 py-3 text-sm font-extrabold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl inline-flex items-center gap-1.5">' +
                icons.share('w-4 h-4') + '<span>إرسال واتساب للمندوب</span>' +
              '</button>' +
              '<button type="button" data-action="disp-copy" class="px-4 py-3 text-sm font-bold border border-[#DDD4CA] dark:border-[#3A3035] bg-white dark:bg-[#161214] rounded-xl inline-flex items-center gap-1.5">' +
                icons.copy('w-4 h-4') + '<span>نسخ الرسالة</span>' +
              '</button>' +
            '</div>' +
          '</form>' +
        '</section>' +

        '<section class="bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] rounded-2xl p-4 sm:p-5 space-y-3">' +
          '<h2 class="text-sm font-extrabold">سجل تحركات السيارات (' + history.length + ')</h2>' +
          (history.length === 0
            ? '<p class="text-center py-6 text-xs text-[#6B625C]">لا توجد تحركات مسجلة.</p>'
            : '<div class="space-y-2">' +
                history.slice(0, 25).map(function (d) {
                  return (
                    '<div class="p-3 rounded-xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#2C2428] flex flex-wrap items-center justify-between gap-2">' +
                      '<div class="min-w-0">' +
                        '<p class="text-xs font-extrabold">' + H.esc(d.vehicleNumber || '-') + ' · ' + H.esc(d.repName || d.repPhone) + ' -> ' + H.esc(d.clientName || '-') + ' (' + H.esc(d.place || '-') + ')</p>' +
                        '<p class="text-[11px] font-mono-tabular text-[#6B625C]">' + H.esc(d.date) + (d.orderedQuantity ? ' · ' + formatNumberEn(d.orderedQuantity) + ' كجم' : '') + '</p>' +
                      '</div>' +
                      (d.id
                        ? '<button type="button" data-action="disp-delete" data-id="' + H.escAttr(d.id) + '" class="p-1.5 text-red-600 hover:bg-red-50 rounded-lg">' + icons.trash('w-4 h-4') + '</button>'
                        : '') +
                    '</div>'
                  );
                }).join('') +
              '</div>') +
        '</section>' +
      '</div>'
    );
  }

  function bindDispatchEvents(rootEl, ctx) {
    const H = window.TagaddodApp;

    function refreshPreview() {
      const box = document.getElementById('dispatchPreviewBox');
      if (!box) return;
      const repAcc = (ctx.accounts || []).find(function (a) { return H.normalizePhone(a.phone) === H.normalizePhone(dispatchState.repPhone); });
      box.textContent = getDispatchWhatsappText(H, {
        date: dispatchState.date,
        vehicleNumber: dispatchState.vehicleNumber,
        repName: (repAcc && repAcc.name) || dispatchState.repPhone,
        clientName: dispatchState.clientName,
        place: dispatchState.place,
        orderedQuantity: dispatchState.orderedQuantity,
        notes: dispatchState.notes,
      });
    }

    H.bindSmartSuggestionField(rootEl, 'disp:client', function () { return dispatchState.clientName; }, function (v) { dispatchState.clientName = v; refreshPreview(); });
    H.bindSmartSuggestionField(rootEl, 'disp:place', function () { return dispatchState.place; }, function (v) { dispatchState.place = v; refreshPreview(); });

    rootEl.addEventListener('input', function (e) {
      const t = e.target;
      if (!t || !t.dataset) return;
      if (t.dataset.field === 'disp-date') { dispatchState.date = t.value; refreshPreview(); }
      if (t.dataset.field === 'disp-vehicle') { dispatchState.vehicleNumber = t.value; refreshPreview(); }
      if (t.dataset.field === 'disp-qty') { dispatchState.orderedQuantity = t.value; refreshPreview(); }
      if (t.dataset.field === 'disp-notes') { dispatchState.notes = t.value; refreshPreview(); }
    });

    rootEl.addEventListener('change', function (e) {
      if (e.target && e.target.dataset && e.target.dataset.field === 'disp-rep') {
        dispatchState.repPhone = e.target.value;
        refreshPreview();
      }
    });

    rootEl.addEventListener('click', async function (e) {
      const btn = e.target.closest ? e.target.closest('[data-action]') : null;
      if (!btn) return;
      const action = btn.dataset.action;

      if (action === 'disp-copy') {
        const box = document.getElementById('dispatchPreviewBox');
        try {
          await navigator.clipboard.writeText(box ? box.textContent : '');
          ctx.onToast('تم نسخ رسالة التحرك.', 'success');
        } catch {
          ctx.onToast('تعذر النسخ.', 'error');
        }
        return;
      }

      if (action === 'disp-whatsapp') {
        const box = document.getElementById('dispatchPreviewBox');
        const text = box ? box.textContent : '';
        const normPhone = H.normalizePhone(dispatchState.repPhone);
        const intl = normPhone.startsWith('0') ? '2' + normPhone : normPhone;
        const url = intl ? ('https://wa.me/' + encodeURIComponent(intl) + '?text=' + encodeURIComponent(text)) : ('https://wa.me/?text=' + encodeURIComponent(text));
        window.open(url, '_blank', 'noopener,noreferrer');
        return;
      }

      if (action === 'disp-delete') {
        if (!confirm('حذف أمر التحرك من Google Sheets؟')) return;
        await ctx.onDeleteDispatchFromSheet(btn.dataset.id);
      }
    });

    const form = document.getElementById('dispatchForm');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        if (!dispatchState.vehicleNumber.trim() || !dispatchState.repPhone || !dispatchState.clientName.trim()) {
          ctx.onToast('أكمل رقم السيارة والمندوب واسم العميل أولاً.', 'warning');
          return;
        }
        const repAcc = (ctx.accounts || []).find(function (a) { return H.normalizePhone(a.phone) === H.normalizePhone(dispatchState.repPhone); });
        ctx.onSaveDispatchToSheet({
          date: dispatchState.date,
          vehicleNumber: dispatchState.vehicleNumber.trim(),
          repPhone: H.normalizePhone(dispatchState.repPhone),
          repName: (repAcc && repAcc.name) || dispatchState.repPhone,
          clientName: dispatchState.clientName.trim(),
          place: dispatchState.place.trim(),
          orderedQuantity: Number(dispatchState.orderedQuantity || 0),
          notes: dispatchState.notes.trim(),
        });
        const vehicles = loadDispatchStorage('tagaddod_dispatch_vehicles_v1', []);
        if (!vehicles.includes(dispatchState.vehicleNumber.trim())) {
          vehicles.unshift(dispatchState.vehicleNumber.trim());
          localStorage.setItem('tagaddod_dispatch_vehicles_v1', JSON.stringify(vehicles.slice(0, 30)));
        }
        dispatchState.clientName = '';
        dispatchState.place = '';
        dispatchState.orderedQuantity = '';
        dispatchState.notes = '';
      });
    }
  }

  // =========================================================================
  // 8. السجلات (RecordsView) — يشمل ملخص شهر المندوب + الكمية من يوم 1 لآخر يوم
  // =========================================================================
  const recState = {
    repMonth: '',
    showClosingsBreakdown: false,
    tripSearch: '',
    fromDate: '',
    toDate: '',
    extraSearch: '',
    extraFromDate: '',
    extraToDate: '',
    allTripsCache: null,
    allTripsBusy: false,
    allTripsError: '',
    allExtraCache: null,
    allExtraBusy: false,
    allExtraError: '',
    exportBusy: false,
    loadedAllMonthKey: '',
    allTripsForStats: null,
    allExtraForStats: null,
    statsBusy: false,
  };

  function computeMonthStats(H, ctx) {
    const activeMonth = recState.repMonth || H.getTodayDateString().slice(0, 7);
    const parts = activeMonth.split('-').map(Number);
    const ymYear = parts[0];
    const ymMonth = parts[1];
    const lastDayOfMonth = ymYear && ymMonth ? new Date(ymYear, ymMonth, 0).getDate() : 31;
    const monthStart = activeMonth + '-01';
    const monthEnd = activeMonth + '-' + String(lastDayOfMonth).padStart(2, '0');
    const userPhoneNorm = H.normalizePhone(ctx.user && ctx.user.phone);

    // مصادر الرحلات
    const tripMap = new Map();
    [].concat(ctx.queuedTrips || [], ctx.trips || [], recState.allTripsForStats || []).forEach(function (t) {
      if (!t) return;
      const d = String(t.date || '').trim();
      if (!d.startsWith(activeMonth)) return;
      if (!ctx.isAdmin && userPhoneNorm) {
        const owner = H.normalizePhone(t.ownerPhone || t.repPhone);
        if (owner && owner !== userPhoneNorm) return;
      }
      const key = t.id || (H.normalizePhone(t.ownerPhone || t.repPhone) + '|' + d + '|' + t.client + '|' + t.place);
      if (!tripMap.has(key)) tripMap.set(key, t);
    });
    const monthTrips = Array.from(tripMap.values());
    const allowanceTotal = monthTrips.reduce(function (s, t) { return s + (Number(t.allowance) || 0); }, 0);

    // مصادر الإضافي
    const extraMap = new Map();
    [].concat(ctx.queuedExtraDays || [], ctx.extraDays || [], recState.allExtraForStats || []).forEach(function (ex) {
      if (!ex) return;
      const d = String(ex.date || '').trim();
      if (!d.startsWith(activeMonth)) return;
      if (!ctx.isAdmin && userPhoneNorm) {
        const owner = H.normalizePhone(ex.ownerPhone);
        if (owner && owner !== userPhoneNorm) return;
      }
      const key = ex.id || (H.normalizePhone(ex.ownerPhone) + '|' + d + '|' + ex.reason);
      if (!extraMap.has(key)) extraMap.set(key, ex);
    });
    const monthExtra = Array.from(extraMap.values());
    const approvedExtra = monthExtra.filter(function (e) { return e.status === 'approved'; }).length;
    const pendingExtra = monthExtra.filter(function (e) { return !e.status || e.status === 'pending' || e.status === 'sync-pending'; }).length;

    // حساب الكميات المستلمة بدقة: فقط من يوم 1 لآخر يوم في الشهر المختار، ومن تقفيل اليوم المسجل فقط
    const allClosings = [].concat(ctx.queuedCloseDays || [], ctx.closeDays || []);
    const seenClosingKeys = new Set();
    const monthClosings = [];

    allClosings.forEach(function (item) {
      if (!item) return;
      const itemDate = normalizeClosingDateStr(item.date);
      if (!itemDate || itemDate < monthStart || itemDate > monthEnd) return;
      if (!ctx.isAdmin && userPhoneNorm) {
        const ownerPhone = H.normalizePhone(item.ownerPhone || item.repPhone);
        if (ownerPhone && ownerPhone !== userPhoneNorm) return;
      }
      const dedupKey = item.id
        ? ('id:' + String(item.id).trim())
        : ('sig:' + itemDate + '|' + normalizeText(item.clientName) + '|' + H.normalizePhone(item.ownerPhone || item.repPhone));
      if (seenClosingKeys.has(dedupKey)) return;
      seenClosingKeys.add(dedupKey);
      monthClosings.push({
        id: item.id || dedupKey,
        date: itemDate,
        clientName: item.clientName || '-',
        truckNumber: item.truckNumber || '-',
        repName: item.repName || '',
        orderedQuantity: Number(item.orderedQuantity || 0),
        receivedQuantity: Number(item.receivedQuantity || 0),
      });
    });

    monthClosings.sort(function (a, b) {
      return a.date > b.date ? -1 : a.date < b.date ? 1 : 0;
    });

    const receivedTotal = monthClosings.reduce(function (s, c) {
      return s + (Number(c.receivedQuantity) || 0);
    }, 0);

    // أكثر العملاء زيارة وأكثر المناطق
    const clientCounts = {};
    const placeCounts = {};
    monthTrips.forEach(function (t) {
      const c = String(t.client || '').trim();
      const p = String(t.place || '').trim();
      if (c) clientCounts[c] = (clientCounts[c] || 0) + 1;
      if (p) placeCounts[p] = (placeCounts[p] || 0) + 1;
    });
    const topClients = Object.keys(clientCounts).map(function (k) { return { name: k, count: clientCounts[k] }; })
      .sort(function (a, b) { return b.count - a.count; }).slice(0, 6);
    const topPlaces = Object.keys(placeCounts).map(function (k) { return { name: k, count: placeCounts[k] }; })
      .sort(function (a, b) { return b.count - a.count; }).slice(0, 6);

    return {
      activeMonth: activeMonth,
      tripDaysCount: monthTrips.length,
      allowanceTotal: allowanceTotal,
      approvedExtra: approvedExtra,
      pendingExtra: pendingExtra,
      receivedTotal: receivedTotal,
      closingsCount: monthClosings.length,
      monthClosings: monthClosings,
      topClients: topClients,
      topPlaces: topPlaces,
      totalClientVisits: monthTrips.length,
    };
  }

  function renderRecordsView(ctx) {
    const H = window.TagaddodApp;
    const icons = H.icons;
    if (!recState.repMonth) {
      recState.repMonth = ctx.summaryMonth || H.getTodayDateString().slice(0, 7);
    }

    const monthOptions = [];
    const now = new Date();
    for (let i = 0; i < 6; i += 1) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const ym = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
      monthOptions.push({ val: ym, label: getMonthLabelAr(ym) });
    }

    const stats = computeMonthStats(H, ctx);
    const maxClientCount = stats.topClients.length ? stats.topClients[0].count : 1;
    const maxPlaceCount = stats.topPlaces.length ? stats.topPlaces[0].count : 1;

    let bodyHtml = '';

    if (ctx.subView === 'home') {
      bodyHtml =
        '<section class="bg-white dark:bg-[#161214] border-2 border-[#6b102e]/60 dark:border-amber-400/50 rounded-2xl p-3.5 sm:p-5 space-y-4 shadow-2xs">' +
          '<div class="flex flex-wrap items-center justify-between gap-3">' +
            '<div class="flex items-center gap-2.5">' +
              '<span class="w-10 h-10 rounded-xl bg-[#FDF2F6] dark:bg-[#2C141E] border border-[#6b102e]/25 text-[#6b102e] dark:text-amber-300 flex items-center justify-center">' +
                icons.barChart('w-5 h-5') +
              '</span>' +
              '<div>' +
                '<h2 class="text-base sm:text-lg font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">ملخص شهر المندوب · ' + H.esc((ctx.user && ctx.user.name) || '') + '</h2>' +
                '<p class="text-[11px] text-[#6B625C] dark:text-[#A89E96]">' + (recState.statsBusy ? 'جاري تحديث إحصائيات الشهر...' : 'إحصائيات شهر ' + H.esc(getMonthLabelAr(stats.activeMonth))) + '</p>' +
              '</div>' +
            '</div>' +
            '<select data-field="rec-rep-month" class="px-3.5 py-2 text-xs font-extrabold bg-[#FAF8F5] dark:bg-[#1E191B] border-2 border-[#6b102e]/40 dark:border-amber-400/50 rounded-xl">' +
              monthOptions.map(function (m) {
                return '<option value="' + H.escAttr(m.val) + '"' + (m.val === stats.activeMonth ? ' selected' : '') + '>' + H.esc(m.label) + '</option>';
              }).join('') +
            '</select>' +
          '</div>' +

          '<div class="grid grid-cols-2 lg:grid-cols-4 gap-3">' +
            '<div class="rounded-2xl p-3.5 bg-blue-50/70 dark:bg-blue-950/20 border-2 border-blue-400/70">' +
              '<span class="text-xs font-bold text-blue-800 dark:text-blue-300">أيام بدل السفر</span>' +
              '<p class="text-xl sm:text-2xl font-extrabold font-mono-tabular mt-1">' + stats.tripDaysCount + ' <span class="text-xs font-bold">يوم</span></p>' +
              '<p class="text-[11px] text-blue-700 dark:text-blue-300 font-mono-tabular mt-0.5">الإجمالي: ' + H.formatMoney(stats.allowanceTotal) + '</p>' +
            '</div>' +

            '<div class="rounded-2xl p-3.5 bg-emerald-50/70 dark:bg-emerald-950/20 border-2 border-emerald-400/70">' +
              '<span class="text-xs font-bold text-emerald-800 dark:text-emerald-300">إضافي معتمد</span>' +
              '<p class="text-xl sm:text-2xl font-extrabold font-mono-tabular mt-1">' + stats.approvedExtra + ' <span class="text-xs font-bold">يوم</span></p>' +
              '<p class="text-[11px] text-emerald-700 dark:text-emerald-300 mt-0.5">تمت الموافقة عليها</p>' +
            '</div>' +

            '<div class="rounded-2xl p-3.5 bg-amber-50/70 dark:bg-amber-950/20 border-2 border-amber-400/70">' +
              '<span class="text-xs font-bold text-amber-800 dark:text-amber-300">إضافي معلّق</span>' +
              '<p class="text-xl sm:text-2xl font-extrabold font-mono-tabular mt-1">' + stats.pendingExtra + ' <span class="text-xs font-bold">يوم</span></p>' +
              '<p class="text-[11px] text-amber-700 dark:text-amber-300 mt-0.5">بانتظار المراجعة</p>' +
            '</div>' +

            '<button type="button" data-action="rec-open-closings-modal" class="text-start rounded-2xl p-3.5 bg-[#FDF2F6] dark:bg-[#2C141E]/70 border-2 border-[#6b102e]/60 hover:border-[#6b102e] transition-all cursor-pointer">' +
              '<div class="flex items-center justify-between gap-1">' +
                '<span class="text-xs font-bold text-[#6b102e] dark:text-amber-300">الكميات المستلمة</span>' +
                '<span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#6b102e]/10 text-[#6b102e] dark:text-amber-300">التفاصيل</span>' +
              '</div>' +
              '<p class="text-xl sm:text-2xl font-extrabold font-mono-tabular mt-1 text-[#6b102e] dark:text-amber-300">' + formatNumberEn(stats.receivedTotal) + '</p>' +
              '<p class="text-[11px] text-[#6b102e]/85 dark:text-amber-200 font-mono-tabular mt-0.5">من ' + stats.closingsCount + ' تقفيل مسجل بالشهر (اضغط للعرض)</p>' +
            '</button>' +
          '</div>' +

          '<div class="grid grid-cols-1 md:grid-cols-2 gap-4">' +
            '<div class="rounded-xl p-3.5 bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#2C2428] space-y-2.5">' +
              '<div class="flex items-center justify-between">' +
                '<h3 class="text-xs font-extrabold text-[#6b102e] dark:text-amber-300">أكثر العملاء زيارةً في الشهر</h3>' +
                '<span class="text-[11px] font-mono-tabular text-[#6B625C]">' + stats.totalClientVisits + ' زيارة</span>' +
              '</div>' +
              (stats.topClients.length === 0
                ? '<p class="text-xs text-[#7A6F67] py-4 text-center">لا توجد زيارات في هذا الشهر.</p>'
                : stats.topClients.map(function (c, i) {
                    const pct = Math.max(8, Math.round((c.count / maxClientCount) * 100));
                    const sharePct = stats.totalClientVisits ? Math.round((c.count / stats.totalClientVisits) * 100) : 0;
                    return (
                      '<div class="space-y-1">' +
                        '<div class="flex items-center justify-between text-xs">' +
                          '<span class="font-bold truncate">#' + (i + 1) + ' ' + H.esc(c.name) + '</span>' +
                          '<span class="font-mono-tabular text-[11px] text-[#6B625C]">' + c.count + ' مرة (' + sharePct + '%)</span>' +
                        '</div>' +
                        '<div class="h-2 rounded-full bg-[#E5DDD5] dark:bg-[#2C2428] overflow-hidden">' +
                          '<div class="h-full rounded-full bg-gradient-to-l from-[#6b102e] to-[#b8325a]" style="width:' + pct + '%"></div>' +
                        '</div>' +
                      '</div>'
                    );
                  }).join('')) +
            '</div>' +

            '<div class="rounded-xl p-3.5 bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#2C2428] space-y-2.5">' +
              '<h3 class="text-xs font-extrabold text-teal-800 dark:text-teal-300">أكثر المناطق سفراً في الشهر</h3>' +
              (stats.topPlaces.length === 0
                ? '<p class="text-xs text-[#7A6F67] py-4 text-center">لا توجد مناطق مسجلة في هذا الشهر.</p>'
                : stats.topPlaces.map(function (p, i) {
                    const pct = Math.max(8, Math.round((p.count / maxPlaceCount) * 100));
                    return (
                      '<div class="space-y-1">' +
                        '<div class="flex items-center justify-between text-xs">' +
                          '<span class="font-bold truncate">#' + (i + 1) + ' ' + H.esc(p.name) + '</span>' +
                          '<span class="font-mono-tabular text-[11px] text-[#6B625C]">' + p.count + ' رحلة</span>' +
                        '</div>' +
                        '<div class="h-2 rounded-full bg-[#E5DDD5] dark:bg-[#2C2428] overflow-hidden">' +
                          '<div class="h-full rounded-full bg-gradient-to-l from-teal-700 to-emerald-500" style="width:' + pct + '%"></div>' +
                        '</div>' +
                      '</div>'
                    );
                  }).join('')) +
            '</div>' +
          '</div>' +
        '</section>' +

        '<div class="grid grid-cols-1 sm:grid-cols-2 gap-4">' +
          '<button type="button" data-action="rec-goto" data-sub="trips" class="text-start bg-white dark:bg-[#161214] border-2 border-blue-500/80 hover:border-blue-600 rounded-2xl p-4 sm:p-5 space-y-2 transition-all">' +
            '<div class="flex items-center justify-between">' +
              '<span class="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300 flex items-center justify-center">' + icons.routeAllowance('w-5 h-5') + '</span>' +
              '<span class="text-xs font-extrabold font-mono-tabular px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300">' + ctx.tripCount + ' رحلة</span>' +
            '</div>' +
            '<h3 class="text-base font-extrabold">سجل رحلات بدل السفر</h3>' +
            '<p class="text-xs text-[#6B625C] dark:text-[#A89E96]">استعراض، بحث شامل، تصدير Excel، وحذف الرحلات.</p>' +
          '</button>' +

          '<button type="button" data-action="rec-goto" data-sub="extra" class="text-start bg-white dark:bg-[#161214] border-2 border-amber-500/80 hover:border-amber-600 rounded-2xl p-4 sm:p-5 space-y-2 transition-all">' +
            '<div class="flex items-center justify-between">' +
              '<span class="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300 flex items-center justify-center">' + icons.extraShift('w-5 h-5') + '</span>' +
              '<span class="text-xs font-extrabold font-mono-tabular px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300">' + ctx.extraCount + ' يوم (' + ctx.pendingExtraCount + ' معلّق)</span>' +
            '</div>' +
            '<h3 class="text-base font-extrabold">سجل الأيام الإضافية</h3>' +
            '<p class="text-xs text-[#6B625C] dark:text-[#A89E96]">مراجعة الطلبات المعلّقة، الموافقة/الرفض، وتصدير Excel.</p>' +
          '</button>' +
        '</div>';
    } else if (ctx.subView === 'trips') {
      const isFullFilter = Boolean(recState.tripSearch.trim() || recState.fromDate || recState.toDate);
      const sourceTrips = isFullFilter && recState.allTripsCache
        ? recState.allTripsCache
        : [].concat(ctx.queuedTrips || [], ctx.trips || []);
      const q = normalizeText(recState.tripSearch);
      const visibleTrips = sourceTrips.filter(function (t) {
        const d = String(t.date || '').trim();
        if (recState.fromDate && d < recState.fromDate) return false;
        if (recState.toDate && d > recState.toDate) return false;
        if (q) {
          return normalizeText(t.repName).includes(q) || normalizeText(t.client).includes(q) || normalizeText(t.place).includes(q);
        }
        return true;
      });
      const matchedTotal = visibleTrips.reduce(function (s, t) { return s + (Number(t.allowance) || 0); }, 0);
      const tripPages = Math.max(1, Math.ceil((ctx.tripCount || 0) / 10));

      bodyHtml =
        '<div class="space-y-4">' +
          '<button type="button" data-action="rec-goto" data-sub="home" class="px-3.5 py-2 text-xs font-extrabold border-2 border-[#881337] dark:border-amber-400 bg-white dark:bg-[#161214] text-[#6b102e] dark:text-amber-300 rounded-xl inline-flex items-center gap-1.5">' +
            icons.arrowRight('w-4 h-4') + '<span>كل السجلات</span>' +
          '</button>' +

          '<section class="bg-[#EDF2F7] dark:bg-[#0D0A0B] border-2 border-blue-500 rounded-2xl p-3 sm:p-5 space-y-4">' +
            '<div class="bg-white dark:bg-[#161214] border-2 border-blue-500/70 rounded-2xl p-3 sm:p-4 flex flex-wrap items-center justify-between gap-3">' +
              '<div>' +
                '<h2 class="text-base font-extrabold">سجل رحلات بدل السفر</h2>' +
                '<p class="text-xs text-[#5E554F] font-mono-tabular">الإجمالي: ' + ctx.tripCount + ' رحلة · بدل السفر: ' + H.formatMoney(ctx.tripAllowanceTotal) + '</p>' +
              '</div>' +
              '<button type="button" data-action="rec-sync-trips" class="px-3.5 py-2 text-xs font-extrabold border-2 border-blue-500/60 bg-[#FAF8F5] dark:bg-[#1E191B] rounded-xl inline-flex items-center gap-1.5">' +
                icons.refreshCw('w-3.5 h-3.5' + (ctx.recordsSyncBusy ? ' animate-spin' : '')) + '<span>تحديث من Google Sheets</span>' +
              '</button>' +
            '</div>' +

            '<div class="grid grid-cols-1 ' + (ctx.isAdmin ? 'sm:grid-cols-4' : 'sm:grid-cols-1') + ' gap-3 items-end">' +
              (ctx.isAdmin
                ? '<label class="block bg-white dark:bg-[#161214] border-2 border-indigo-500 rounded-2xl p-3 text-xs font-extrabold space-y-1"><span>من تاريخ</span><input type="date" data-field="rec-trip-from" value="' + H.escAttr(recState.fromDate) + '" class="w-full px-3 py-2 text-sm font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl" /></label>' +
                  '<label class="block bg-white dark:bg-[#161214] border-2 border-sky-600 rounded-2xl p-3 text-xs font-extrabold space-y-1"><span>إلى تاريخ</span><input type="date" data-field="rec-trip-to" value="' + H.escAttr(recState.toDate) + '" class="w-full px-3 py-2 text-sm font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl" /></label>'
                : '') +
              '<label class="block bg-white dark:bg-[#161214] border-2 border-teal-600 rounded-2xl p-3 text-xs font-extrabold space-y-1"><span>بحث شامل</span><input type="search" data-field="rec-trip-search" value="' + H.escAttr(recState.tripSearch) + '" placeholder="اسم المندوب أو العميل أو المكان..." class="w-full px-3 py-2 text-sm bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl" /></label>' +
              (ctx.isAdmin
                ? '<button type="button" data-action="rec-export-trips" ' + (recState.exportBusy ? 'disabled ' : '') + 'class="px-4 py-3 text-sm font-extrabold text-white bg-emerald-700 hover:bg-emerald-800 rounded-2xl inline-flex items-center justify-center gap-1.5 min-h-[54px]">' + icons.download('w-4 h-4') + '<span>' + (recState.exportBusy ? 'جاري التصدير...' : 'تصدير Excel') + '</span></button>'
                : '') +
            '</div>' +

            (isFullFilter
              ? '<div class="p-3 rounded-xl bg-[#FDF2F6] dark:bg-[#2C141E] border border-[#6b102e]/25 flex flex-wrap items-center justify-between gap-2 text-xs font-bold">' +
                  (recState.allTripsBusy ? '<span>جاري البحث في كل الصفحات...</span>' : '<span>النتائج: ' + visibleTrips.length + ' رحلة · البدل: ' + H.formatMoney(matchedTotal) + '</span>') +
                  '<button type="button" data-action="rec-clear-trip-filter" class="px-2.5 py-1 bg-white dark:bg-[#1E191B] border rounded-lg">مسح الفلتر</button>' +
                '</div>'
              : '') +

            '<div class="space-y-2.5">' +
              (visibleTrips.length === 0
                ? '<p class="py-8 text-center text-xs font-bold text-[#6B625C] bg-white dark:bg-[#161214] rounded-xl">لا توجد رحلات في هذا العرض.</p>'
                : visibleTrips.map(function (trip) {
                    const qItem = trip.isLocalQueue ? ctx.findQueuedRecord('add_trip', trip.id) : null;
                    return (
                      '<article class="rounded-2xl border-2 border-blue-500/70 bg-white dark:bg-[#161214] p-3 sm:p-4 space-y-2">' +
                        '<div class="flex items-start justify-between gap-2">' +
                          '<div><h3 class="text-sm font-extrabold">' + H.esc(trip.repName) + '</h3><p class="text-xs font-mono-tabular text-[#6B625C]">' + H.esc(trip.date) + '</p></div>' +
                          '<span class="px-2.5 py-1 rounded-lg bg-[#FDF2F6] dark:bg-[#2C141E] text-[#6b102e] dark:text-amber-300 text-xs font-extrabold font-mono-tabular">' + Number(trip.allowance || 0).toFixed(2) + ' ج.م</span>' +
                        '</div>' +
                        '<div class="text-xs text-[#5E554F] dark:text-[#B5ABA3]">العميل: <strong>' + H.esc(trip.client || '-') + '</strong> · المكان: <strong>' + H.esc(trip.place || '-') + '</strong></div>' +
                        '<div class="flex items-center justify-between gap-2 pt-1 border-t border-[#E5DDD5] dark:border-[#2C2428]">' +
                          '<span class="text-[11px] font-mono-tabular text-[#7A6F67]">' + H.esc(H.formatTimestamp(trip.timestamp)) + '</span>' +
                          (trip.isLocalQueue && qItem
                            ? '<div class="inline-flex gap-2"><button type="button" data-action="rec-retry-q" data-qid="' + H.escAttr(qItem.requestId) + '" class="px-2.5 py-1 text-xs font-bold bg-neutral-200 dark:bg-neutral-800 rounded-lg">إعادة</button><button type="button" data-action="rec-remove-q" data-qid="' + H.escAttr(qItem.requestId) + '" class="px-2.5 py-1 text-xs font-bold text-red-600">إلغاء</button></div>'
                            : '<button type="button" data-action="rec-del-trip" data-id="' + H.escAttr(trip.id) + '" class="px-2.5 py-1 text-xs font-bold text-red-600 inline-flex items-center gap-1">' + icons.trash('w-3.5 h-3.5') + '<span>حذف</span></button>') +
                        '</div>' +
                      '</article>'
                    );
                  }).join('')) +
            '</div>' +

            (!isFullFilter && tripPages > 1
              ? '<div class="flex items-center justify-center gap-3 pt-2">' +
                  '<button type="button" data-action="rec-trip-prev" ' + (ctx.currentPage <= 1 ? 'disabled ' : '') + 'class="px-3 py-1.5 text-xs font-bold border rounded-lg disabled:opacity-40">السابق</button>' +
                  '<span class="text-xs font-mono-tabular">صفحة ' + ctx.currentPage + ' من ' + tripPages + '</span>' +
                  '<button type="button" data-action="rec-trip-next" ' + (ctx.currentPage >= tripPages ? 'disabled ' : '') + 'class="px-3 py-1.5 text-xs font-bold border rounded-lg disabled:opacity-40">التالي</button>' +
                '</div>'
              : '') +
          '</section>' +
        '</div>';
    } else if (ctx.subView === 'extra') {
      const isFullExtra = Boolean(recState.extraSearch.trim() || recState.extraFromDate || recState.extraToDate);
      const sourceExtra = isFullExtra && recState.allExtraCache
        ? recState.allExtraCache
        : [].concat(ctx.queuedExtraDays || [], ctx.extraDays || []);
      const q = normalizeText(recState.extraSearch);
      const visibleExtra = sourceExtra.filter(function (ex) {
        const d = String(ex.date || '').trim();
        if (recState.extraFromDate && d < recState.extraFromDate) return false;
        if (recState.extraToDate && d > recState.extraToDate) return false;
        if (q) {
          return normalizeText(ex.repName).includes(q) || normalizeText(ex.reason).includes(q);
        }
        return true;
      });
      const extraPages = Math.max(1, Math.ceil((ctx.extraCount || 0) / 10));

      bodyHtml =
        '<div class="space-y-4">' +
          '<button type="button" data-action="rec-goto" data-sub="home" class="px-3.5 py-2 text-xs font-extrabold border-2 border-[#881337] dark:border-amber-400 bg-white dark:bg-[#161214] text-[#6b102e] dark:text-amber-300 rounded-xl inline-flex items-center gap-1.5">' +
            icons.arrowRight('w-4 h-4') + '<span>كل السجلات</span>' +
          '</button>' +

          '<section class="bg-[#EDF2F7] dark:bg-[#0D0A0B] border-2 border-amber-500 rounded-2xl p-3 sm:p-5 space-y-4">' +
            '<div class="bg-white dark:bg-[#161214] border-2 border-amber-500/70 rounded-2xl p-3 sm:p-4 flex flex-wrap items-center justify-between gap-3">' +
              '<div>' +
                '<h2 class="text-base font-extrabold">سجل الأيام الإضافية</h2>' +
                '<p class="text-xs text-[#5E554F] font-mono-tabular">الإجمالي: ' + ctx.extraCount + ' · تحت المراجعة: ' + ctx.pendingExtraCount + '</p>' +
              '</div>' +
              '<button type="button" data-action="rec-sync-extra" class="px-3.5 py-2 text-xs font-extrabold border-2 border-amber-500/60 bg-[#FAF8F5] dark:bg-[#1E191B] rounded-xl inline-flex items-center gap-1.5">' +
                icons.refreshCw('w-3.5 h-3.5' + (ctx.recordsSyncBusy ? ' animate-spin' : '')) + '<span>تحديث من Google Sheets</span>' +
              '</button>' +
            '</div>' +

            '<div class="grid grid-cols-1 ' + (ctx.isAdmin ? 'sm:grid-cols-4' : 'sm:grid-cols-1') + ' gap-3 items-end">' +
              (ctx.isAdmin
                ? '<label class="block bg-white dark:bg-[#161214] border-2 border-indigo-500 rounded-2xl p-3 text-xs font-extrabold space-y-1"><span>من تاريخ</span><input type="date" data-field="rec-extra-from" value="' + H.escAttr(recState.extraFromDate) + '" class="w-full px-3 py-2 text-sm font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl" /></label>' +
                  '<label class="block bg-white dark:bg-[#161214] border-2 border-sky-600 rounded-2xl p-3 text-xs font-extrabold space-y-1"><span>إلى تاريخ</span><input type="date" data-field="rec-extra-to" value="' + H.escAttr(recState.extraToDate) + '" class="w-full px-3 py-2 text-sm font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl" /></label>'
                : '') +
              '<label class="block bg-white dark:bg-[#161214] border-2 border-teal-600 rounded-2xl p-3 text-xs font-extrabold space-y-1"><span>بحث شامل</span><input type="search" data-field="rec-extra-search" value="' + H.escAttr(recState.extraSearch) + '" placeholder="اسم المندوب أو السبب..." class="w-full px-3 py-2 text-sm bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl" /></label>' +
              (ctx.isAdmin
                ? '<button type="button" data-action="rec-export-extra" ' + (recState.exportBusy ? 'disabled ' : '') + 'class="px-4 py-3 text-sm font-extrabold text-white bg-emerald-700 hover:bg-emerald-800 rounded-2xl inline-flex items-center justify-center gap-1.5 min-h-[54px]">' + icons.download('w-4 h-4') + '<span>' + (recState.exportBusy ? 'جاري التصدير...' : 'تصدير Excel') + '</span></button>'
                : '') +
            '</div>' +

            (ctx.isAdmin && ((ctx.pendingExtraIds && ctx.pendingExtraIds.length > 0) || ctx.pendingExtraCount > 0)
              ? '<div class="p-3 rounded-xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#2C2428] flex flex-wrap items-center gap-2.5">' +
                  '<strong class="text-xs">السجلات المعلّقة على الخادم: ' + ((ctx.pendingExtraIds && ctx.pendingExtraIds.length) || ctx.pendingExtraCount) + '</strong>' +
                  '<button type="button" data-action="rec-bulk-approve" class="px-3 py-1.5 text-xs font-bold text-white bg-emerald-700 rounded-lg">قبول كل الأيام المعلّقة</button>' +
                  '<button type="button" data-action="rec-bulk-reject" class="px-3 py-1.5 text-xs font-bold text-red-700 bg-red-100 rounded-lg">رفض كل الأيام المعلّقة</button>' +
                  (ctx.hasFailedExtraReviews ? '<button type="button" data-action="rec-retry-failed-extra" class="px-3 py-1.5 text-xs font-bold border rounded-lg">إعادة إرسال المتعذر</button>' : '') +
                '</div>'
              : '') +

            '<div class="space-y-2.5">' +
              (visibleExtra.length === 0
                ? '<p class="py-8 text-center text-xs font-bold text-[#6B625C] bg-white dark:bg-[#161214] rounded-xl">لا توجد أيام إضافية في هذا العرض.</p>'
                : visibleExtra.map(function (item) {
                    const rq = !item.isLocalQueue ? ctx.findQueuedReview('extra', item.id) : null;
                    const displayStatus = rq ? (rq.status === 'failed' ? 'sync-failed' : 'sync-pending') : (item.status || 'pending');
                    const qItem = item.isLocalQueue ? ctx.findQueuedRecord('add_extra_day', item.id) : null;
                    const safeProof = H.safeHttpUrl(item.proofUrl || '');
                    return (
                      '<article class="rounded-2xl border-2 border-amber-500/70 bg-white dark:bg-[#161214] p-3 sm:p-4 space-y-2">' +
                        '<div class="flex items-start justify-between gap-2">' +
                          '<div><h3 class="text-sm font-extrabold">' + H.esc(item.repName) + '</h3><p class="text-xs font-mono-tabular text-[#6B625C]">' + H.esc(item.date) + '</p></div>' +
                          '<span class="px-2 py-0.5 text-[11px] font-bold rounded-md ' + getStatusBadgeClass(displayStatus) + '">' + H.esc(H.reviewLabel(displayStatus)) + '</span>' +
                        '</div>' +
                        '<p class="text-xs font-semibold">' + H.esc(item.reason || '-') + '</p>' +
                        (safeProof ? '<a href="' + H.escAttr(safeProof) + '" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1 text-xs font-bold text-[#6b102e] dark:text-amber-400 underline">عرض صورة الإثبات</a>' : '') +
                        '<div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E5DDD5] dark:border-[#2C2428]">' +
                          '<span class="text-[11px] font-mono-tabular text-[#7A6F67]">' + H.esc(H.formatTimestamp(item.timestamp)) + '</span>' +
                          '<div class="flex items-center gap-1.5">' +
                            (rq ? '<button type="button" data-action="rec-remove-q" data-qid="' + H.escAttr(rq.requestId) + '" class="text-xs text-red-600 underline">إلغاء</button>' : '') +
                            (ctx.isAdmin && item.status === 'pending' && !rq && !item.isLocalQueue
                              ? '<button type="button" data-action="rec-approve-one" data-id="' + H.escAttr(item.id) + '" class="px-2.5 py-1 text-xs font-bold text-emerald-700 bg-emerald-100 rounded-lg">قبول</button>' +
                                '<button type="button" data-action="rec-reject-one" data-id="' + H.escAttr(item.id) + '" class="px-2.5 py-1 text-xs font-bold text-red-700 bg-red-100 rounded-lg">رفض</button>'
                              : '') +
                            (item.isLocalQueue && qItem
                              ? '<button type="button" data-action="rec-retry-q" data-qid="' + H.escAttr(qItem.requestId) + '" class="px-2 py-1 text-xs font-bold bg-neutral-200 dark:bg-neutral-800 rounded-lg">إعادة</button>' +
                                '<button type="button" data-action="rec-remove-q" data-qid="' + H.escAttr(qItem.requestId) + '" class="px-2 py-1 text-xs font-bold text-red-600">إلغاء</button>'
                              : '<button type="button" data-action="rec-del-extra" data-id="' + H.escAttr(item.id) + '" class="p-1.5 text-red-600 rounded-lg">' + icons.trash('w-4 h-4') + '</button>') +
                          '</div>' +
                        '</div>' +
                      '</article>'
                    );
                  }).join('')) +
            '</div>' +

            (!isFullExtra && extraPages > 1
              ? '<div class="flex items-center justify-center gap-3 pt-2">' +
                  '<button type="button" data-action="rec-extra-prev" ' + (ctx.extraCurrentPage <= 1 ? 'disabled ' : '') + 'class="px-3 py-1.5 text-xs font-bold border rounded-lg disabled:opacity-40">السابق</button>' +
                  '<span class="text-xs font-mono-tabular">صفحة ' + ctx.extraCurrentPage + ' من ' + extraPages + '</span>' +
                  '<button type="button" data-action="rec-extra-next" ' + (ctx.extraCurrentPage >= extraPages ? 'disabled ' : '') + 'class="px-3 py-1.5 text-xs font-bold border rounded-lg disabled:opacity-40">التالي</button>' +
                '</div>'
              : '') +
          '</section>' +
        '</div>';
    }

    // نافذة تفاصيل التقفيلات المحتسبة في إجمالي الكمية المستلمة
    const modalHtml = recState.showClosingsBreakdown
      ? '<div class="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">' +
          '<div role="dialog" aria-modal="true" class="w-full max-w-2xl max-h-[84vh] bg-white dark:bg-[#161214] border-2 border-[#6b102e]/60 dark:border-amber-400/60 rounded-2xl p-4 sm:p-5 shadow-2xl flex flex-col gap-3">' +
            '<div class="flex items-center justify-between gap-2 pb-2 border-b border-[#E5DDD5] dark:border-[#2C2428]">' +
              '<div>' +
                '<h3 class="text-sm sm:text-base font-extrabold text-[#6b102e] dark:text-amber-300">تفاصيل الكميات المستلمة — ' + H.esc(getMonthLabelAr(stats.activeMonth)) + '</h3>' +
                '<p class="text-xs text-[#6B625C] font-mono-tabular">الإجمالي الدقيق: ' + formatNumberEn(stats.receivedTotal) + ' كجم من ' + stats.closingsCount + ' تقفيل (من يوم 1 لآخر يوم بالشهر)</p>' +
              '</div>' +
              '<button type="button" data-action="rec-close-closings-modal" class="p-1.5 rounded-lg border border-[#DDD4CA] dark:border-[#3A3035]">' + icons.x('w-4 h-4') + '</button>' +
            '</div>' +
            '<div class="overflow-y-auto space-y-2 flex-1">' +
              (stats.monthClosings.length === 0
                ? '<p class="py-8 text-center text-xs text-[#6B625C]">لا توجد تقفيلات مسجلة في هذا الشهر.</p>'
                : stats.monthClosings.map(function (c, i) {
                    return (
                      '<div class="p-2.5 rounded-xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#2C2428] flex items-center justify-between gap-2 text-xs">' +
                        '<div>' +
                          '<p class="font-extrabold">' + (i + 1) + '. ' + H.esc(c.clientName) + ' <span class="text-[#6B625C] font-normal">(' + H.esc(c.truckNumber) + ')</span></p>' +
                          '<p class="text-[11px] font-mono-tabular text-[#6B625C]">' + H.esc(c.date) + (c.repName ? ' · ' + H.esc(c.repName) : '') + '</p>' +
                        '</div>' +
                        '<strong class="font-mono-tabular text-sm text-emerald-700 dark:text-emerald-400">' + formatNumberEn(c.receivedQuantity) + ' كجم</strong>' +
                      '</div>'
                    );
                  }).join('')) +
            '</div>' +
          '</div>' +
        '</div>'
      : '';

    return (
      '<div class="space-y-6">' +
        '<header class="relative overflow-hidden rounded-2xl p-4 sm:p-5 border border-[#881337]/35 bg-gradient-to-l from-[#3D0A1B] via-[#260611] to-[#150409] text-white shadow-sm">' +
          '<div class="relative z-10 flex items-center justify-between gap-3">' +
            '<div class="flex items-center gap-3">' +
              '<span class="w-11 h-11 rounded-2xl bg-white/10 ring-1 ring-amber-400/40 text-amber-300 flex items-center justify-center shrink-0">' +
                icons.recordsLedger('w-5 h-5') +
              '</span>' +
              '<div>' +
                '<span class="inline-block text-[10px] font-bold tracking-wide text-amber-300 bg-white/10 px-2 py-0.5 rounded-full mb-1">المتابعة والتقارير</span>' +
                '<h1 class="text-lg sm:text-xl font-extrabold">السجلات وملخص الشهر</h1>' +
                '<p class="text-xs text-white/80 mt-0.5">متابعة بدل السفر، الإضافي، وإجمالي الكميات المستلمة بدقة من يوم 1 لآخر الشهر.</p>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</header>' +

        bodyHtml +

        // شريط حالة المزامنة المباشر أسفل السجلات
        '<div class="rounded-2xl p-3.5 bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] space-y-2">' +
          '<div class="flex flex-wrap items-center justify-between gap-2 text-xs">' +
            '<span class="font-bold text-[#3E3630] dark:text-[#D5CEC8]">' +
              (ctx.recordsSyncBusy ? 'جاري مزامنة السجلات مع Google Sheets...' : ctx.recordsSyncError ? H.esc(ctx.recordsSyncError) : (ctx.recordsSyncReady ? 'السجلات محدّثة ومتزامنة' : 'اضغط تحديث لمزامنة السجلات')) +
            '</span>' +
            '<span class="text-[11px] font-mono-tabular text-[#7A6F67]">' + (ctx.recordsLastUpdate ? 'آخر تحديث: ' + H.esc(ctx.recordsLastUpdate) : '') + '</span>' +
          '</div>' +
          (ctx.recordsSyncBusy
            ? '<div class="h-1.5 rounded-full bg-[#EFEAE3] dark:bg-[#2C2428] overflow-hidden"><div class="h-full bg-[#6b102e] dark:bg-amber-400 animate-sheet-progress rounded-full"></div></div>'
            : '') +
        '</div>' +

        modalHtml +
      '</div>'
    );
  }

  function bindRecordsEvents(rootEl, ctx) {
    const H = window.TagaddodApp;

    // تحميل كامل رحلات وأيام الشهر المختار في الخلفية لكي يكون الملخص والرسوم البيانية دقيقين 100%
    const activeM = recState.repMonth || H.getTodayDateString().slice(0, 7);
    if (ctx.subView === 'home' && recState.loadedAllMonthKey !== activeM && navigator.onLine) {
      recState.loadedAllMonthKey = activeM;
      recState.statsBusy = true;
      const parts = activeM.split('-').map(Number);
      const lastD = new Date(parts[0], parts[1], 0).getDate();
      const from = activeM + '-01';
      const to = activeM + '-' + String(lastD).padStart(2, '0');
      Promise.allSettled([ctx.onFetchAllTrips(from, to), ctx.onFetchAllExtraDays(from, to)]).then(function (results) {
        if (results[0].status === 'fulfilled') recState.allTripsForStats = results[0].value;
        if (results[1].status === 'fulfilled') recState.allExtraForStats = results[1].value;
        recState.statsBusy = false;
        if (H.getCurrentTab() === 'recordsTab') H.rerender();
      });
    }

    async function loadFullFilterTripsIfNeeded() {
      if (recState.allTripsCache || recState.allTripsBusy || !navigator.onLine) return;
      recState.allTripsBusy = true;
      H.rerenderKeepingFocus();
      try {
        recState.allTripsCache = await ctx.onFetchAllTrips('', '');
      } catch (err) {
        recState.allTripsError = (err && err.message) || 'تعذر تحميل كافة الرحلات.';
      } finally {
        recState.allTripsBusy = false;
        H.rerenderKeepingFocus();
      }
    }

    async function loadFullFilterExtraIfNeeded() {
      if (recState.allExtraCache || recState.allExtraBusy || !navigator.onLine) return;
      recState.allExtraBusy = true;
      H.rerenderKeepingFocus();
      try {
        recState.allExtraCache = await ctx.onFetchAllExtraDays('', '');
      } catch (err) {
        recState.allExtraError = (err && err.message) || 'تعذر تحميل كافة الأيام الإضافية.';
      } finally {
        recState.allExtraBusy = false;
        H.rerenderKeepingFocus();
      }
    }

    rootEl.addEventListener('change', function (e) {
      const t = e.target;
      if (!t || !t.dataset) return;
      if (t.dataset.field === 'rec-rep-month') {
        recState.repMonth = t.value;
        recState.loadedAllMonthKey = '';
        ctx.onChangeSummaryMonth(t.value);
      } else if (t.dataset.field === 'rec-trip-from') {
        recState.fromDate = t.value;
        loadFullFilterTripsIfNeeded();
        H.rerenderKeepingFocus();
      } else if (t.dataset.field === 'rec-trip-to') {
        recState.toDate = t.value;
        loadFullFilterTripsIfNeeded();
        H.rerenderKeepingFocus();
      } else if (t.dataset.field === 'rec-extra-from') {
        recState.extraFromDate = t.value;
        loadFullFilterExtraIfNeeded();
        H.rerenderKeepingFocus();
      } else if (t.dataset.field === 'rec-extra-to') {
        recState.extraToDate = t.value;
        loadFullFilterExtraIfNeeded();
        H.rerenderKeepingFocus();
      }
    });

    rootEl.addEventListener('input', function (e) {
      const t = e.target;
      if (!t || !t.dataset) return;
      if (t.dataset.field === 'rec-trip-search') {
        recState.tripSearch = t.value;
        loadFullFilterTripsIfNeeded();
        H.rerenderKeepingFocus();
      } else if (t.dataset.field === 'rec-extra-search') {
        recState.extraSearch = t.value;
        loadFullFilterExtraIfNeeded();
        H.rerenderKeepingFocus();
      }
    });

    rootEl.addEventListener('click', async function (e) {
      const btn = e.target.closest ? e.target.closest('[data-action]') : null;
      if (!btn) return;
      const action = btn.dataset.action;

      if (action === 'rec-open-closings-modal') { recState.showClosingsBreakdown = true; H.rerender(); return; }
      if (action === 'rec-close-closings-modal') { recState.showClosingsBreakdown = false; H.rerender(); return; }
      if (action === 'rec-goto') { ctx.onChangeSubView(btn.dataset.sub); return; }
      if (action === 'rec-sync-trips') { recState.allTripsCache = null; await ctx.onSyncNow(); return; }
      if (action === 'rec-sync-extra') { recState.allExtraCache = null; await ctx.onSyncNow(); return; }
      if (action === 'rec-clear-trip-filter') { recState.tripSearch = ''; recState.fromDate = ''; recState.toDate = ''; H.rerender(); return; }
      if (action === 'rec-export-trips') {
        recState.exportBusy = true; H.rerender();
        try { await ctx.onExportTripsExcel(recState.fromDate, recState.toDate); } finally { recState.exportBusy = false; H.rerender(); }
        return;
      }
      if (action === 'rec-export-extra') {
        recState.exportBusy = true; H.rerender();
        try { await ctx.onExportExtraExcel(recState.extraFromDate, recState.extraToDate); } finally { recState.exportBusy = false; H.rerender(); }
        return;
      }
      if (action === 'rec-trip-prev') { ctx.onChangeTripPage(ctx.currentPage - 1); return; }
      if (action === 'rec-trip-next') { ctx.onChangeTripPage(ctx.currentPage + 1); return; }
      if (action === 'rec-extra-prev') { ctx.onChangeExtraPage(ctx.extraCurrentPage - 1); return; }
      if (action === 'rec-extra-next') { ctx.onChangeExtraPage(ctx.extraCurrentPage + 1); return; }
      if (action === 'rec-bulk-approve') { ctx.onBulkReviewExtra('approved'); return; }
      if (action === 'rec-bulk-reject') { ctx.onBulkReviewExtra('rejected'); return; }
      if (action === 'rec-retry-failed-extra') { ctx.onRetryFailedExtraReviews(); return; }
      if (action === 'rec-approve-one') {
        if (!confirm('هل تريد قبول اليوم الإضافي؟')) return;
        ctx.onSingleReviewExtra(btn.dataset.id, 'approved');
        return;
      }
      if (action === 'rec-reject-one') {
        if (!confirm('هل تريد رفض اليوم الإضافي؟')) return;
        ctx.onSingleReviewExtra(btn.dataset.id, 'rejected');
        return;
      }
      if (action === 'rec-del-trip') {
        if (!confirm('حذف الرحلة نهائياً من Google Sheets؟')) return;
        await ctx.onDeleteTrip(btn.dataset.id);
        return;
      }
      if (action === 'rec-del-extra') {
        if (!confirm('حذف اليوم الإضافي نهائياً من Google Sheets؟')) return;
        await ctx.onDeleteExtraDay(btn.dataset.id);
        return;
      }
      if (action === 'rec-retry-q') { ctx.onRetryQueue(btn.dataset.qid); return; }
      if (action === 'rec-remove-q') { ctx.onRemoveQueue(btn.dataset.qid); }
    });
  }

  // =========================================================================
  // 9. إدارة النظام (AdminView - للمشرف فقط)
  // =========================================================================
  const adminState = {
    allowanceDraft: '',
    newName: '',
    newPhone: '',
    newRole: 'rep',
    restorePreview: null, // { backup, diff }
    restoreBusy: false,
    restoreProgress: { done: 0, total: 0, label: '' },
  };

  function renderAdminView(ctx) {
    const H = window.TagaddodApp;
    const icons = H.icons;
    if (!adminState.allowanceDraft) adminState.allowanceDraft = String(ctx.allowance || 50);

    const kpis = ctx.adminKpis || {
      totalTrips: 0, totalAllowance: 0, pendingExtra: ctx.pendingExtraCount || 0, clientsCount: ctx.clientLocationsCount || 0,
    };
    const summary = ctx.monthlySummary || [];
    const maxTrips = summary.reduce(function (m, r) { return Math.max(m, Number(r.trips || 0)); }, 1);

    return (
      '<div class="space-y-6">' +
        '<header class="relative overflow-hidden rounded-2xl p-4 sm:p-5 border border-[#881337]/35 bg-gradient-to-l from-[#4A0B20] via-[#2B0713] to-[#19050B] text-white shadow-sm">' +
          '<div class="relative z-10 flex items-center justify-between gap-3">' +
            '<div class="flex items-center gap-3">' +
              '<span class="w-11 h-11 rounded-2xl bg-white/10 ring-1 ring-amber-400/40 text-amber-300 flex items-center justify-center shrink-0">' +
                icons.fleetAdmin('w-5 h-5') +
              '</span>' +
              '<div>' +
                '<span class="inline-block text-[10px] font-bold tracking-wide text-amber-300 bg-white/10 px-2 py-0.5 rounded-full mb-1">لوحة المشرف</span>' +
                '<h1 class="text-lg sm:text-xl font-extrabold">إدارة النظام والحسابات</h1>' +
                '<p class="text-xs text-white/80 mt-0.5">إدارة المناديب، قيمة بدل السفر، الإحصائيات الشهرية، والنسخ الاحتياطي.</p>' +
              '</div>' +
            '</div>' +
            '<button type="button" data-action="admin-sync" class="px-3.5 py-2 text-xs font-extrabold bg-white/15 hover:bg-white/25 rounded-xl inline-flex items-center gap-1.5">' +
              icons.refreshCw('w-3.5 h-3.5') + '<span>تحديث</span>' +
            '</button>' +
          '</div>' +
        '</header>' +

        // مؤشرات الأداء
        '<div class="grid grid-cols-2 lg:grid-cols-4 gap-3">' +
          '<div class="rounded-2xl p-4 bg-white dark:bg-[#161214] border-2 border-blue-500/70"><span class="text-xs font-bold text-[#6B625C]">إجمالي الرحلات</span><p class="text-2xl font-extrabold font-mono-tabular mt-1">' + formatNumberEn(kpis.totalTrips) + '</p></div>' +
          '<div class="rounded-2xl p-4 bg-white dark:bg-[#161214] border-2 border-emerald-500/70"><span class="text-xs font-bold text-[#6B625C]">إجمالي بدل السفر</span><p class="text-xl font-extrabold font-mono-tabular mt-1">' + H.formatMoney(kpis.totalAllowance) + '</p></div>' +
          '<button type="button" data-action="admin-open-pending" class="text-start rounded-2xl p-4 bg-white dark:bg-[#161214] border-2 border-amber-500/70 hover:border-amber-600"><span class="text-xs font-bold text-amber-700">إضافي معلّق</span><p class="text-2xl font-extrabold font-mono-tabular mt-1">' + (ctx.pendingExtraCount || kpis.pendingExtra || 0) + '</p></button>' +
          '<div class="rounded-2xl p-4 bg-white dark:bg-[#161214] border-2 border-teal-500/70"><span class="text-xs font-bold text-[#6B625C]">مواقع العملاء</span><p class="text-2xl font-extrabold font-mono-tabular mt-1">' + (ctx.clientLocationsCount || kpis.clientsCount || 0) + '</p></div>' +
        '</div>' +

        // أداء المناديب الشهري
        '<section class="bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] rounded-2xl p-4 sm:p-5 space-y-3">' +
          '<div class="flex flex-wrap items-center justify-between gap-2">' +
            '<h2 class="text-sm font-extrabold">ملخص أداء المناديب الشهري (' + H.esc(getMonthLabelAr(ctx.summaryMonth)) + ')</h2>' +
            '<input type="month" data-field="admin-month" value="' + H.escAttr(ctx.summaryMonth) + '" class="px-3 py-1.5 text-xs font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl" />' +
          '</div>' +
          (summary.length === 0
            ? '<p class="text-xs text-[#7A6F67] py-4 text-center">لا توجد بيانات ملخص لهذا الشهر.</p>'
            : '<div class="space-y-2.5">' +
                summary.map(function (row) {
                  const pct = Math.max(6, Math.round((Number(row.trips || 0) / maxTrips) * 100));
                  return (
                    '<div class="space-y-1">' +
                      '<div class="flex justify-between text-xs">' +
                        '<span class="font-bold">' + H.esc(row.repName || row.repPhone) + '</span>' +
                        '<span class="font-mono-tabular">' + (row.trips || 0) + ' رحلة · ' + H.formatMoney(row.allowanceTotal || 0) + ' · إضافي معتمد: ' + (row.approvedExtra || 0) + '</span>' +
                      '</div>' +
                      '<div class="h-2 rounded-full bg-[#EFEAE3] dark:bg-[#2C2428] overflow-hidden"><div class="h-full bg-[#6b102e] dark:bg-amber-400 rounded-full" style="width:' + pct + '%"></div></div>' +
                    '</div>'
                  );
                }).join('') +
              '</div>') +
        '</section>' +

        // قيمة بدل السفر + إضافة حساب
        '<div class="grid grid-cols-1 md:grid-cols-2 gap-4">' +
          '<section class="bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] rounded-2xl p-4 space-y-3">' +
            '<h2 class="text-sm font-extrabold">قيمة بدل السفر الافتراضية</h2>' +
            '<form id="adminAllowanceForm" class="flex items-center gap-2">' +
              '<input type="number" min="0" step="1" data-field="admin-allowance" value="' + H.escAttr(adminState.allowanceDraft) + '" class="flex-1 px-3 py-2 text-sm font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl" />' +
              '<button type="submit" class="px-4 py-2 text-xs font-extrabold text-white bg-[#6b102e] rounded-xl">حفظ البدل</button>' +
            '</form>' +
            '<p class="text-[11px] text-[#7A6F67]">حالة المزامنة: ' + H.esc(ctx.syncStatusMessage) + '</p>' +
          '</section>' +

          '<section class="bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] rounded-2xl p-4 space-y-3">' +
            '<h2 class="text-sm font-extrabold">إضافة حساب مندوب / مشرف جديد</h2>' +
            '<form id="adminAddAccountForm" class="grid grid-cols-1 sm:grid-cols-3 gap-2">' +
              '<input type="text" data-field="admin-new-name" value="' + H.escAttr(adminState.newName) + '" placeholder="الاسم" required class="px-3 py-2 text-xs bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl" />' +
              '<input type="tel" data-field="admin-new-phone" value="' + H.escAttr(adminState.newPhone) + '" placeholder="رقم الهاتف" required class="px-3 py-2 text-xs font-mono-tabular bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl" />' +
              '<select data-field="admin-new-role" class="px-3 py-2 text-xs bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] rounded-xl">' +
                '<option value="rep"' + (adminState.newRole === 'rep' ? ' selected' : '') + '>مندوب</option>' +
                '<option value="admin"' + (adminState.newRole === 'admin' ? ' selected' : '') + '>مشرف</option>' +
              '</select>' +
              '<button type="submit" class="sm:col-span-3 py-2.5 text-xs font-extrabold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl">إضافة الحساب</button>' +
            '</form>' +
          '</section>' +
        '</div>' +

        // قائمة الحسابات
        '<section class="bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] rounded-2xl p-4 sm:p-5 space-y-3">' +
          '<h2 class="text-sm font-extrabold">الحسابات المسجلة (' + (ctx.accounts || []).length + ')</h2>' +
          '<div class="space-y-2">' +
            (ctx.accounts || []).map(function (acc) {
              const ph = H.normalizePhone(acc.phone);
              const isPrimary = ph === PRIMARY_ADMIN_PHONE;
              return (
                '<div class="p-3 rounded-xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#2C2428] flex flex-wrap items-center justify-between gap-2">' +
                  '<div>' +
                    '<p class="text-xs font-extrabold">' + H.esc(acc.name) + (isPrimary ? ' <span class="text-[#6b102e] dark:text-amber-300">(المشرف الرئيسي)</span>' : '') + '</p>' +
                    '<p class="text-[11px] font-mono-tabular text-[#6B625C]">' + H.esc(ph) + ' · ' + (acc.role === 'admin' ? 'مشرف' : 'مندوب') + '</p>' +
                  '</div>' +
                  '<div class="flex items-center gap-1.5">' +
                    '<button type="button" data-action="admin-reset-pass" data-phone="' + H.escAttr(ph) + '" ' + (isPrimary ? 'disabled ' : '') + 'class="px-2.5 py-1 text-xs font-bold bg-amber-100 text-amber-800 rounded-lg disabled:opacity-40">إعادة ضبط الباسورد</button>' +
                    (!isPrimary ? '<button type="button" data-action="admin-del-acc" data-phone="' + H.escAttr(ph) + '" class="px-2.5 py-1 text-xs font-bold text-red-600 bg-red-50 rounded-lg">حذف</button>' : '') +
                  '</div>' +
                '</div>'
              );
            }).join('') +
          '</div>' +
        '</section>' +

        // النسخ الاحتياطي والاستعادة الآمنة
        '<section class="bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] rounded-2xl p-4 sm:p-5 space-y-3">' +
          '<h2 class="text-sm font-extrabold">النسخ الاحتياطي والدمج الآمن (JSON)</h2>' +
          '<div class="flex flex-wrap items-center gap-2.5">' +
            '<button type="button" data-action="admin-export-backup" class="px-4 py-2.5 text-xs font-extrabold text-white bg-[#6b102e] rounded-xl inline-flex items-center gap-1.5">' + icons.download('w-4 h-4') + '<span>تنزيل نسخة احتياطية كاملة</span></button>' +
            '<label class="px-4 py-2.5 text-xs font-extrabold border-2 border-[#6b102e]/50 text-[#6b102e] dark:text-amber-300 rounded-xl cursor-pointer inline-flex items-center gap-1.5">' +
              '<span>استيراد ملف نسخة احتياطية</span>' +
              '<input type="file" accept=".json,application/json" data-field="admin-restore-file" class="hidden" />' +
            '</label>' +
          '</div>' +
          (adminState.restorePreview
            ? '<div class="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300 space-y-2.5 text-xs">' +
                '<p class="font-extrabold">معاينة الدمج الآمن (بدون استبدال السجلات الموجودة):</p>' +
                '<p class="font-mono-tabular">حسابات جديدة: ' + adminState.restorePreview.diff.newAccounts.length + ' · مواقع: ' + adminState.restorePreview.diff.newLocations.length + ' · رحلات: ' + adminState.restorePreview.diff.newTrips.length + ' · إضافي: ' + adminState.restorePreview.diff.newExtraDays.length + ' · تسويات: ' + adminState.restorePreview.diff.newSettlements.length + '</p>' +
                (adminState.restoreBusy
                  ? '<p class="font-bold text-[#6b102e]">' + H.esc(adminState.restoreProgress.label) + ' (' + adminState.restoreProgress.done + '/' + adminState.restoreProgress.total + ')</p>'
                  : '<div class="flex gap-2"><button type="button" data-action="admin-exec-restore" class="px-3.5 py-1.5 font-bold text-white bg-emerald-700 rounded-lg">تنفيذ الدمج الآمن</button><button type="button" data-action="admin-cancel-restore" class="px-3.5 py-1.5 font-bold border rounded-lg">إلغاء</button></div>') +
              '</div>'
            : '') +
        '</section>' +
      '</div>'
    );
  }

  function bindAdminEvents(rootEl, ctx) {
    const H = window.TagaddodApp;

    rootEl.addEventListener('input', function (e) {
      const t = e.target;
      if (!t || !t.dataset) return;
      if (t.dataset.field === 'admin-allowance') adminState.allowanceDraft = t.value;
      if (t.dataset.field === 'admin-new-name') adminState.newName = t.value;
      if (t.dataset.field === 'admin-new-phone') adminState.newPhone = t.value;
      if (t.dataset.field === 'admin-new-role') adminState.newRole = t.value;
    });

    rootEl.addEventListener('change', async function (e) {
      const t = e.target;
      if (!t || !t.dataset) return;
      if (t.dataset.field === 'admin-month') {
        ctx.onChangeSummaryMonth(t.value);
        return;
      }
      if (t.dataset.field === 'admin-restore-file' && t.files && t.files[0]) {
        try {
          const text = await t.files[0].text();
          adminState.restorePreview = await ctx.onPrepareRestoreBackup(text);
          H.rerender();
        } catch (err) {
          ctx.onToast((err && err.message) || 'ملف النسخة غير صالح.', 'error');
        }
      }
    });

    rootEl.addEventListener('click', async function (e) {
      const btn = e.target.closest ? e.target.closest('[data-action]') : null;
      if (!btn) return;
      const action = btn.dataset.action;

      if (action === 'admin-sync') { await ctx.onSyncNow(); return; }
      if (action === 'admin-open-pending') { ctx.onOpenPendingExtraReview(); return; }
      if (action === 'admin-export-backup') { await ctx.onExportBackup(); return; }
      if (action === 'admin-cancel-restore') { adminState.restorePreview = null; H.rerender(); return; }
      if (action === 'admin-exec-restore' && adminState.restorePreview) {
        adminState.restoreBusy = true;
        H.rerender();
        try {
          await ctx.onExecuteRestoreBackup(adminState.restorePreview.backup, adminState.restorePreview.diff, function (done, total, label) {
            adminState.restoreProgress = { done: done, total: total, label: label };
            H.rerender();
          });
          adminState.restorePreview = null;
        } finally {
          adminState.restoreBusy = false;
          H.rerender();
        }
        return;
      }
      if (action === 'admin-reset-pass') {
        if (!confirm('إعادة ضبط كلمة السر لهذا الحساب؟')) return;
        await ctx.onResetPassword(btn.dataset.phone);
        return;
      }
      if (action === 'admin-del-acc') {
        if (!confirm('حذف هذا الحساب نهائياً؟')) return;
        await ctx.onDeleteAccount(btn.dataset.phone);
      }
    });

    const allowForm = document.getElementById('adminAllowanceForm');
    if (allowForm) {
      allowForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        const val = Number(adminState.allowanceDraft);
        if (isNaN(val) || val < 0) {
          ctx.onToast('أدخل قيمة بدل سفر صحيحة.', 'warning');
          return;
        }
        await ctx.onSaveAllowance(val);
      });
    }

    const addForm = document.getElementById('adminAddAccountForm');
    if (addForm) {
      addForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        const ph = H.normalizePhone(adminState.newPhone);
        if (!adminState.newName.trim() || ph.length < 10) {
          ctx.onToast('أدخل الاسم ورقم هاتف صحيح.', 'warning');
          return;
        }
        await ctx.onAddAccount({
          name: adminState.newName.trim(),
          phone: ph,
          role: adminState.newRole,
        });
        adminState.newName = '';
        adminState.newPhone = '';
      });
    }
  }

  window.TagaddodViews = {
    renderDailyClosing: renderDailyClosingView,
    bindDailyClosing: bindDailyClosingEvents,
    renderBasculeTolls: renderBasculeTollsView,
    bindBasculeTolls: bindBasculeTollsEvents,
    renderTripForm: renderTripFormView,
    bindTripForm: bindTripFormEvents,
    renderExtraDayForm: renderExtraDayFormView,
    bindExtraDayForm: bindExtraDayFormEvents,
    renderLocations: renderLocationsView,
    bindLocations: bindLocationsEvents,
    renderSettlement: renderSettlementView,
    bindSettlement: bindSettlementEvents,
    renderDispatch: renderDispatchView,
    bindDispatch: bindDispatchEvents,
    renderRecords: renderRecordsView,
    bindRecords: bindRecordsEvents,
    renderAdmin: renderAdminView,
    bindAdmin: bindAdminEvents,
  };
})(window);
