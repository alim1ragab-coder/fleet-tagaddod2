import {QueuedMutation} from '../types';

export interface DescribedQueuedItem {
  requestId: string;
  action: string;
  title: string;
  detail: string;
  failed: boolean;
  status: 'queued' | 'failed';
  error?: string;
}

export function describeQueuedMutation(item: QueuedMutation): DescribedQueuedItem {
  const p = item.payload || {};
  const failed = item.status === 'failed';
  let title = 'طلب محفوظ';
  let detail = '';

  switch (item.action) {
    case 'add_trip':
      title = 'رحلة بدل سفر';
      detail = [p.date, p.client, p.place].filter(Boolean).join(' · ') || 'رحلة جديدة';
      break;
    case 'add_extra_day':
      title = 'يوم عمل إضافي';
      detail = [p.date, p.reason].filter(Boolean).join(' · ') || 'طلب يوم إضافي';
      break;
    case 'add_close_day':
      title = 'تقفيل اليوم';
      detail =
        [p.date, p.client, p.receivedQty ? `${p.receivedQty} كجم` : '']
          .filter(Boolean)
          .join(' · ') || 'تقفيل يوم جديد';
      break;
    case 'add_settlement':
      title = p.isCustody ? 'مصاريف البسكول والعهدة' : 'تسوية العهدة';
      detail =
        [p.date, p.repName, p.receivedToday ? `وارد ${p.receivedToday}` : '']
          .filter(Boolean)
          .join(' · ') || 'حفظ مصاريف';
      break;
    case 'add_location':
      title = 'موقع عميل GPS';
      detail = [p.clientName, p.place].filter(Boolean).join(' · ') || 'إحداثيات عميل';
      break;
    case 'add_dispatch':
      title = 'تحرك سيارة';
      detail = [p.date, p.vehicleNumber, p.clientName].filter(Boolean).join(' · ') || 'خط سير سيارة';
      break;
    case 'review_records':
      title = p.status === 'approved' ? 'موافقة يوم إضافي' : 'رفض يوم إضافي';
      detail = `${Array.isArray(p.ids) ? p.ids.length : 1} سجل`;
      break;
    default:
      title = 'عملية معلّقة';
      detail = item.action;
      break;
  }

  return {
    requestId: item.requestId,
    action: item.action,
    title,
    detail,
    failed,
    status: item.status,
    error: item.error || undefined,
  };
}
