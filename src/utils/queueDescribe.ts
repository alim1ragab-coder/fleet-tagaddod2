import {QueuedMutation} from '../types';

export interface DescribedQueuedItem {
  requestId: string;
  title: string;
  detail: string;
  failed: boolean;
  error: string;
}

export function describeQueuedMutation(item: QueuedMutation): DescribedQueuedItem {
  const p = item.payload || {};
  const failed = item.status === 'failed';
  const error = item.error || '';

  if (item.action === 'add_trip') {
    const parts = [p.client, p.place, p.date].filter(Boolean);
    return {
      requestId: item.requestId,
      title: 'بدل سفر',
      detail: parts.length ? parts.join(' · ') : 'رحلة بدل سفر جديدة',
      failed,
      error,
    };
  }

  if (item.action === 'add_extra_day') {
    const parts = [p.date, p.reason].filter(Boolean);
    return {
      requestId: item.requestId,
      title: 'يوم عمل إضافي',
      detail: parts.length ? parts.join(' · ') : 'طلب يوم إضافي',
      failed,
      error,
    };
  }

  if (item.action === 'add_close_day') {
    const qty = Number(p.receivedQty || 0);
    const parts = [
      p.client || '',
      qty > 0 ? `الكمية: ${qty}` : '',
      p.vehicle || '',
      p.date || '',
    ].filter(Boolean);
    return {
      requestId: item.requestId,
      title: 'تقفيل اليوم',
      detail: parts.length ? parts.join(' · ') : 'سجل تقفيل يومي',
      failed,
      error,
    };
  }

  if (item.action === 'add_settlement') {
    if (p.isCustody) {
      const expenses = Array.isArray(p.expenses) ? p.expenses : [];
      const names = expenses
        .map((exp: any) => {
          const kind = exp?.type === 'cards' ? 'كارتات' : 'بسكول';
          return `${kind} ${String(exp?.name || '').trim()}`.trim();
        })
        .filter(Boolean);
      const spent = Number(p.spent || 0);
      const summary = [
        names.length ? names.join('، ') : 'حركة عهدة',
        spent > 0 ? `${spent} ج` : '',
        p.date || '',
      ]
        .filter(Boolean)
        .join(' · ');
      return {
        requestId: item.requestId,
        title: 'البسكول والكارتات',
        detail: summary,
        failed,
        error,
      };
    }

    const spent = Number(p.spent || 0);
    const parts = [
      spent > 0 ? `المنصرف: ${spent} ج` : 'تسوية مالية',
      p.date || '',
    ].filter(Boolean);
    return {
      requestId: item.requestId,
      title: 'تسوية العهدة',
      detail: parts.join(' · '),
      failed,
      error,
    };
  }

  if (item.action === 'add_location') {
    const parts = [p.clientName, p.place].filter(Boolean);
    return {
      requestId: item.requestId,
      title: 'موقع عميل',
      detail: parts.length ? parts.join(' · ') : 'موقع عميل جديد',
      failed,
      error,
    };
  }

  if (item.action === 'add_dispatch') {
    const parts = [p.vehicleNumber, p.driverName, p.routeTo].filter(Boolean);
    return {
      requestId: item.requestId,
      title: 'تحرك سيارة',
      detail: parts.length ? parts.join(' · ') : 'بيانات تحرك سيارة',
      failed,
      error,
    };
  }

  if (item.action === 'save_dispatch_vehicle') {
    const parts = [p.vehicleType, p.vehicleNumber, p.driverName].filter(Boolean);
    return {
      requestId: item.requestId,
      title: 'حفظ عربية وسائق',
      detail: parts.length ? parts.join(' · ') : 'بيانات عربية للربط التلقائي',
      failed,
      error,
    };
  }

  if (item.action === 'delete_dispatch_vehicle') {
    return {
      requestId: item.requestId,
      title: 'حذف عربية',
      detail: p.vehicleNumber || 'حذف عربية من المحفوظات',
      failed,
      error,
    };
  }

  if (item.action === 'review_records') {
    return {
      requestId: item.requestId,
      title: 'مراجعة سجل',
      detail: p.date ? `تاريخ: ${p.date}` : 'اعتماد أو رفض سجل',
      failed,
      error,
    };
  }

  return {
    requestId: item.requestId,
    title: 'عملية محفوظة',
    detail: p.date || 'طلب معلق بانتظار المزامنة',
    failed,
    error,
  };
}
