import React, {useMemo, useState} from 'react';
import {
  Crosshair,
  ExternalLink,
  Loader2,
  MapPin,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import {Account, ClientLocation, QueuedMutation} from '../types';
import {getCurrentGpsCoordinates, normalizePhone} from '../utils/sheetsApi';
import {recordFieldSuggestion} from '../utils/suggestionStore';
import {SmartSuggestionInput} from './FormAssist';

interface LocationsViewProps {
  user: Account;
  isAdmin: boolean;
  savedPlaces: string[];
  savedClients: string[];
  clientLocations: ClientLocation[];
  queuedLocations: ClientLocation[];
  findQueueItem: (action: string, localId: string) => QueuedMutation | null;
  onEnqueueLocation: (payload: Record<string, any>) => boolean;
  onDeleteLocation: (id: string) => Promise<boolean>;
  onRetryQueue: (requestId: string) => Promise<void>;
  onRemoveQueue: (requestId: string) => void;
  onSyncNow: () => Promise<boolean>;
  onToast: (msg: string, kind?: 'info' | 'success' | 'warning' | 'error', duration?: number) => void;
}

export function LocationsView({
  user,
  isAdmin,
  savedPlaces,
  savedClients,
  clientLocations,
  queuedLocations,
  findQueueItem,
  onEnqueueLocation,
  onDeleteLocation,
  onRetryQueue,
  onRemoveQueue,
  onSyncNow,
  onToast,
}: LocationsViewProps) {
  const [clientName, setClientName] = useState('');
  const [place, setPlace] = useState('');
  const [mapsUrl, setMapsUrl] = useState('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [notes, setNotes] = useState('');
  const [gpsBusy, setGpsBusy] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const handleCaptureGps = async () => {
    setGpsBusy(true);
    try {
      const coords = await getCurrentGpsCoordinates();
      setLat(String(coords.lat));
      setLng(String(coords.lng));
      setMapsUrl(`https://www.google.com/maps?q=${coords.lat},${coords.lng}`);
      onToast('تم التقاط إحداثيات موقعك الحالية.', 'success');
    } catch (err: any) {
      onToast(err?.message || 'تعذر تحديد الموقع الجغرافي.', 'warning', 6000);
    } finally {
      setGpsBusy(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientName.trim()) {
      onToast('اكتب اسم العميل.', 'warning');
      return;
    }
    if (!mapsUrl.trim()) {
      onToast('التقط موقع GPS أو الصق رابط خرائط جوجل.', 'warning');
      return;
    }

    recordFieldSuggestion('locations:client', clientName.trim());
    if (place.trim()) recordFieldSuggestion('locations:place', place.trim());

    const ok = onEnqueueLocation({
      clientName: clientName.trim(),
      place: place.trim(),
      mapsUrl: mapsUrl.trim(),
      lat,
      lng,
      notes: notes.trim(),
    });
    if (ok) {
      setClientName('');
      setPlace('');
      setMapsUrl('');
      setLat('');
      setLng('');
      setNotes('');
      if (navigator.onLine) {
        onToast('جاري حفظ موقع العميل...', 'info');
      }
    }
  };

  const combinedLocations = useMemo(() => {
    const all = [...queuedLocations, ...clientLocations];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return all;
    return all.filter(
      (l) =>
        l.clientName.toLowerCase().includes(q) ||
        (l.place || '').toLowerCase().includes(q) ||
        (l.notes || '').toLowerCase().includes(q)
    );
  }, [clientLocations, queuedLocations, searchQuery]);

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <section className="bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] rounded-[26px] p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex items-center justify-between gap-2 border-b border-[#EFEAE3] dark:border-[#2C2428] pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-[#0D9488] text-white flex items-center justify-center">
              <MapPin className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                دليل مواقع العملاء GPS
              </h2>
              <p className="text-xs text-[#6B625C] dark:text-[#A89E96]">
                حفظ إحداثيات العملاء لسهولة الوصول بالخرائط
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onSyncNow()}
            className="px-3 py-2 text-xs font-bold border border-[#E5DDD5] dark:border-[#342A2E] rounded-xl inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>تحديث</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5 text-xs font-bold">
              <label htmlFor="locClientInput">
                اسم العميل <span className="text-red-600">*</span>
              </label>
              <SmartSuggestionInput
                id="locClientInput"
                fieldKey="locations:client"
                value={clientName}
                onChangeValue={setClientName}
                suggestions={savedClients}
                suggestionLabel="العملاء"
                placeholder="اسم العميل"
                required
              />
            </div>

            <div className="space-y-1.5 text-xs font-bold">
              <label htmlFor="locPlaceInput">المنطقة / البلد</label>
              <SmartSuggestionInput
                id="locPlaceInput"
                fieldKey="locations:place"
                value={place}
                onChangeValue={setPlace}
                suggestions={savedPlaces}
                suggestionLabel="الأماكن"
                placeholder="مثال: كفر الزيات"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <button
              type="button"
              disabled={gpsBusy}
              onClick={handleCaptureGps}
              className="px-4 py-3 text-xs font-extrabold text-white bg-[#0D9488] hover:bg-[#0F766E] disabled:opacity-50 rounded-2xl inline-flex items-center justify-center gap-2 shrink-0"
            >
              {gpsBusy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Crosshair className="w-4 h-4" />
              )}
              <span>{gpsBusy ? 'جاري تحديد GPS...' : 'التقاط موقعي الحالي'}</span>
            </button>

            <input
              type="url"
              dir="ltr"
              required
              value={mapsUrl}
              onChange={(e) => setMapsUrl(e.target.value)}
              placeholder="رابط خرائط جوجل (يُملأ تلقائياً بالـ GPS)"
              className="flex-1 px-3.5 py-3 text-xs sm:text-sm font-mono-tabular text-left bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E] rounded-2xl"
            />
          </div>

          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="ملاحظات إضافية للمكان (اختياري)"
            className="w-full px-3.5 py-2.5 text-sm font-semibold bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E] rounded-2xl"
          />

          <button
            type="submit"
            className="w-full py-3.5 min-h-[48px] text-sm font-extrabold text-white bg-[#0F2942] hover:opacity-95 rounded-2xl shadow-xs"
          >
            حفظ موقع العميل
          </button>
        </form>
      </section>

      {/* Saved Directory */}
      <section className="bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] rounded-[26px] p-5 space-y-3.5 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="text-sm sm:text-base font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
            المواقع المسجلة ({combinedLocations.length})
          </h3>
          <div className="relative sm:w-64">
            <Search className="w-4 h-4 text-[#7E767A] absolute top-1/2 -translate-y-1/2 start-3" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث بالعميل أو البلد..."
              className="w-full ps-9 pe-3 py-2 text-xs font-semibold bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E] rounded-xl"
            />
          </div>
        </div>

        {combinedLocations.length === 0 ? (
          <p className="text-center py-6 text-xs text-[#6B625C] dark:text-[#A89E96]">
            لا توجد مواقع مطابقة.
          </p>
        ) : (
          <div className="space-y-2.5">
            {combinedLocations.map((loc) => {
              const qItem = loc.isLocalQueue ? findQueueItem('add_location', loc.id) : null;
              const canDelete =
                !loc.isLocalQueue &&
                (isAdmin || normalizePhone(loc.ownerPhone) === normalizePhone(user.phone));
              return (
                <div
                  key={loc.id}
                  className="p-3.5 rounded-2xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#E5DDD5] dark:border-[#342A2E] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong className="text-sm font-extrabold text-[#1E1A18] dark:text-[#F5F2F0]">
                        {loc.clientName}
                      </strong>
                      {loc.place && (
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-lg bg-teal-50 dark:bg-teal-950/40 text-teal-800 dark:text-teal-200">
                          {loc.place}
                        </span>
                      )}
                      {loc.isLocalQueue && (
                        <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                          {loc.queueItemStatus === 'failed' ? 'تعذر الإرسال' : 'بانتظار المزامنة'}
                        </span>
                      )}
                    </div>
                    {loc.notes && (
                      <p className="text-xs text-[#5E554F] dark:text-[#A89E96]">{loc.notes}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {loc.mapsUrl && (
                      <a
                        href={loc.mapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-2 text-xs font-extrabold text-white bg-[#0D9488] hover:bg-[#0F766E] rounded-xl inline-flex items-center gap-1"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>خرائط</span>
                      </a>
                    )}
                    {qItem && (
                      <>
                        <button
                          type="button"
                          onClick={() => onRetryQueue(qItem.requestId)}
                          className="px-2.5 py-2 text-xs font-bold bg-amber-500 text-white rounded-xl"
                        >
                          إعادة
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveQueue(qItem.requestId)}
                          className="p-2 text-red-600 rounded-xl"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => {
                          if (confirm(`هل تريد حذف موقع ${loc.clientName}؟`)) {
                            onDeleteLocation(loc.id);
                          }
                        }}
                        className="p-2 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-xl"
                        aria-label="حذف الموقع"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
