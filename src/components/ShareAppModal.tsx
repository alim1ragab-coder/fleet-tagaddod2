import {
  Check,
  Copy,
  Download,
  Mail,
  MessageCircle,
  Send,
  Share2,
  X,
} from 'lucide-react';
import {useState} from 'react';
import {
  downloadDataUrl,
  SharePayload,
  triggerUniversalShare,
} from '../utils/shareHelper';

interface ShareAppModalProps {
  payload: SharePayload | null;
  onClose: () => void;
  onToast: (
    msg: string,
    kind?: 'info' | 'success' | 'warning' | 'error',
    duration?: number
  ) => void;
}

export function ShareAppModal({payload, onClose, onToast}: ShareAppModalProps) {
  const [copied, setCopied] = useState(false);

  if (!payload) return null;

  const encodedText = encodeURIComponent(payload.text);
  const encodedTitle = encodeURIComponent(payload.title);
  const attachments = (payload.attachments || []).filter((a) => Boolean(a.dataUrl));

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(payload.text);
      setCopied(true);
      onToast('تم نسخ نص المشاركة بالكامل.', 'success');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      onToast('تعذر النسخ التلقائي — حدد النص وانسخه يدوياً.', 'warning');
    }
  };

  const handleNativeShare = async () => {
    const res = await triggerUniversalShare(payload);
    if (res === 'shared') {
      onToast('تمت المشاركة بنجاح.', 'success');
      onClose();
    } else if (res === 'fallback') {
      onToast(
        'مشاركة النظام المباشرة غير متاحة في هذا المتصفح — اختر تطبيقاً من الأسفل.',
        'info'
      );
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white dark:bg-[#161214] border border-[#E5DDD5] dark:border-[#2C2428] rounded-3xl overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 bg-gradient-to-l from-[#6b102e] to-[#881337] text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Share2 className="w-5 h-5 text-amber-300" />
            <div>
              <h3 className="text-sm sm:text-base font-extrabold">
                مشاركة عبر أي تطبيق مراسلة
              </h3>
              <p className="text-[11px] text-white/80">
                اختر التطبيق المناسب أو انسخ النص وحمّل الصور المرفقة
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
          {/* Message preview */}
          <div className="p-3.5 rounded-2xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] space-y-2">
            <div className="flex items-center justify-between text-[11px] font-bold text-[#6B625C] dark:text-[#A89E96]">
              <span>نص الرسالة الجاهز للإرسال</span>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 text-[#6b102e] dark:text-amber-400"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'تم النسخ' : 'نسخ النص'}</span>
              </button>
            </div>
            <pre className="text-xs font-sans whitespace-pre-wrap text-[#1E1A18] dark:text-[#F5F2F0] leading-relaxed">
              {payload.text}
            </pre>
          </div>

          {/* Native System Share */}
          {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
            <button
              type="button"
              onClick={handleNativeShare}
              className="w-full py-3 px-4 text-sm font-extrabold text-white bg-gradient-to-l from-[#6b102e] to-[#9b1640] hover:opacity-95 rounded-xl inline-flex items-center justify-center gap-2 shadow-sm"
            >
              <Share2 className="w-4 h-4 text-amber-300" />
              <span>فتح قائمة تطبيقات الجهاز (واتساب / تيليجرام / ماسنجر...)</span>
            </button>
          )}

          {/* Direct Messaging Apps Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <a
              href={`https://wa.me/?text=${encodedText}`}
              target="_blank"
              rel="noopener noreferrer"
              className="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
            >
              <MessageCircle className="w-4 h-4 shrink-0" />
              <span>واتساب</span>
            </a>

            <a
              href={`https://t.me/share/url?url=&text=${encodedText}`}
              target="_blank"
              rel="noopener noreferrer"
              className="py-2.5 px-3 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
            >
              <Send className="w-4 h-4 shrink-0" />
              <span>تيليجرام</span>
            </a>

            <a
              href={`sms:?body=${encodedText}`}
              className="py-2.5 px-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
            >
              <MessageCircle className="w-4 h-4 shrink-0" />
              <span>رسائل SMS</span>
            </a>

            <a
              href={`mailto:?subject=${encodedTitle}&body=${encodedText}`}
              className="py-2.5 px-3 rounded-xl bg-slate-700 hover:bg-slate-800 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
            >
              <Mail className="w-4 h-4 shrink-0" />
              <span>الإيميل</span>
            </a>
          </div>

          <button
            type="button"
            onClick={handleCopy}
            className="w-full py-2.5 px-4 text-xs font-bold border border-[#DDD4CA] dark:border-[#3A3035] hover:bg-[#FAF8F5] dark:hover:bg-[#1E191B] text-[#1E1A18] dark:text-[#F5F2F0] rounded-xl inline-flex items-center justify-center gap-2"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
            <span>نسخ النص للصق في ماسنجر أو أي تطبيق آخر</span>
          </button>

          {/* Proof Image Attachments Download */}
          {attachments.length > 0 && (
            <div className="pt-2 border-t border-[#EFEAE3] dark:border-[#2C2428] space-y-2.5">
              <p className="text-xs font-bold text-[#3D3631] dark:text-[#D5CCC4]">
                الصور المرفقة للإرسال ({attachments.length})
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {attachments.map((att, idx) => (
                  <div
                    key={`${att.filename}_${idx}`}
                    className="p-2.5 rounded-xl bg-[#FAF8F5] dark:bg-[#1E191B] border border-[#DDD4CA] dark:border-[#3A3035] flex items-center justify-between gap-2.5"
                  >
                    <img
                      src={att.dataUrl}
                      alt={att.filename}
                      className="w-11 h-11 rounded-lg object-cover border border-[#DDD4CA] shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-bold truncate text-[#1E1A18] dark:text-[#F5F2F0]">
                        {att.filename}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          downloadDataUrl(att.dataUrl, att.filename);
                          onToast('تم تنزيل الصورة لإرفاقها في المحادثة.', 'success');
                        }}
                        className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-[#6b102e] dark:text-amber-400 underline"
                      >
                        <Download className="w-3 h-3" />
                        <span>حفظ الصورة على الجهاز</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
