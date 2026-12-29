import express from 'express';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';
import {GoogleGenAI} from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SHEET_URL =
  process.env.TAGADDOD_SHEET_URL ||
  'https://script.google.com/macros/s/AKfycbzJ7556QIAnGH_kGbXF_aTyaQQZjvxXKlfcjDEas_qXdvFOhj8OoVGVvXO4H9-_4enE2w/exec';

const ALLOWED_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/aac',
  'audio/flac',
  'audio/3gpp',
]);

const MAX_AUDIO_BASE64_LENGTH = 10_000_000;
const MAX_TRANSCRIPT_LENGTH = 2000;
const MAX_LIST_TEXT_LENGTH = 10_000;
const MAX_PARSED_LIST_MOVEMENTS = 60;
const MAX_LIST_ITEMS = 150;
const MAX_LIST_ITEM_LENGTH = 80;
const MAX_PARSED_VEHICLES = 4;
const GEMINI_TIMEOUT_MS = 11_500;
const GEMINI_LIST_TIMEOUT_MS = 19_000;

const VOICE_SYSTEM_INSTRUCTION = `أنت محلل صوتي متخصص في تسجيل حركات مناديب جمع زيت الطعام باللهجة المصرية.
أخرج JSON مطابقًا للمخطط المحدد فقط بدون أي شرح إضافي.

القواعد الصارمة:
1) intent:
- "depart" لو الجملة بتحكي عن تحرك/طلوع/مشي/سفر.
- "return" لو الجملة بتحكي عن رجوع/عودة/تقفيل/وصول بكمية.

2) repName:
- اسم المندوب اللي اتنطق في الجملة فقط.
- ممنوع تمامًا تخترع اسم أو تاخده من أي حساب أو قائمة لو مش مسموع فعلاً في الجملة.
- لو مفيش اسم مندوب مسموع، سيبه "".
- استخدم قائمة المناديب المرفقة للتدقيق الإملائي فقط لو الاسم اتقال فعلاً، ومن غير ما تكمل اسم أول باسم عيلة ما اتقالش.

3) vehicles:
- كل عربية اتذكرت في الجملة في عنصر مستقل (بحد أقصى 4).
- حقل text: عبارة العربية زي ما اتقالت بالحرف (مثال: "فنطاس"، "جامبو"، "فنطاس 50 طن"، "فنطاس 20 طن"، "فنطاس محمود 50 طن").
- ممنوع تمامًا تألف نوع عربية أو رقم عربية مش مسموع.
- مهم جدًا: أي رقم مع وحدة جوه نص العربية زي «50 طن» أو «20 طن» هو سعة العربية، مش كمية مستلمة. خليه جوه text وممنوع تحطه في quantity أو unit.
- الكمية (quantity وunit) بتيجي من جملة الرجوع بس لما تتقال مع فعل زي (جاب / نزل / حمّل / سلّم / معاه) وبنفس الوحدة اللي قالها (مثل "طن"، "كجم"، "شيكارة"، "جركن"، "برميل").
- لو في جملة رجوع قال عربيتين والأولى جابت 5 طن والتانية قال رقم بس زي «والجامبو 3»، خُد 3 بنفس وحدة الأولى.
- في جملة التحرك (depart) أو لو مفيش كمية مستلمة، خلي quantity وunit فاضيين.

4) destination وclient:
- destination: الوجهة/المكان بس، وتقف عند أول «عند» / «عند العميل» / «للعميل» / «على العميل» / «لـ العميل» / «العميل» وقبل أي عربية أو سواق. ممنوع تشمل اسم عميل ولا عربية ولا كلمة «العميل». لو مفيش وجهة واضحة سيبها "".
- client: اسم العميل لو اتقال بعد «عند» / «عند العميل» / «للعميل» / «العميل». لو مش مسموع سيبه "".

5) الوقت (departedAt وreturnedAt):
- بصيغة 24 ساعة HH:mm (مثال: 4 العصر = "16:00"، 11 الصبح = "11:00").
- في جملة التحرك اكتب الوقت في departedAt وسيب returnedAt "".
- في جملة الرجوع اكتب الوقت في returnedAt وسيب departedAt "".
- لو مفيش وقت مسموع في الجملة سيب الحقل فاضي "" (ممنوع 0:0 أو 00:00).

6) قاعدة عامة: لو مش متأكد من أي حقل سيبه فاضي "" وممنوع تخترع أو تفترض أي معلومة.`;

const VOICE_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    intent: {
      type: 'string',
      enum: ['depart', 'return'],
      description: 'نوع الحركة: depart للتحرك أو return للرجوع',
    },
    repName: {
      type: 'string',
      description: 'اسم المندوب كما اتقال في الجملة أو نص فارغ',
    },
    vehicles: {
      type: 'array',
      description: 'قائمة العربيات المذكورة في الجملة',
      items: {
        type: 'object',
        properties: {
          text: {
            type: 'string',
            description: 'عبارة العربية بالحرف كما اتقالت شاملة السعة لو ذكرت',
          },
          quantity: {
            type: 'number',
            description: 'الكمية المستلمة في جملة الرجوع فقط، ولا تُملأ بسعة العربية',
          },
          unit: {
            type: 'string',
            description: 'وحدة الكمية المستلمة في جملة الرجوع فقط',
          },
        },
        required: ['text'],
      },
    },
    destination: {
      type: 'string',
      description: 'الوجهة بدون العميل وبدون العربية أو نص فارغ',
    },
    client: {
      type: 'string',
      description: 'اسم العميل أو نص فارغ',
    },
    departedAt: {
      type: 'string',
      description: 'وقت التحرك بصيغة HH:mm بنظام 24 ساعة أو نص فارغ',
    },
    returnedAt: {
      type: 'string',
      description: 'وقت الرجوع بصيغة HH:mm بنظام 24 ساعة أو نص فارغ',
    },
  },
  required: [
    'intent',
    'repName',
    'vehicles',
    'destination',
    'client',
    'departedAt',
    'returnedAt',
  ],
};

function sanitizeVoiceMimeType(raw: unknown): string {
  const base = String(raw || '').split(';')[0].trim().toLowerCase();
  if (ALLOWED_AUDIO_MIMES.has(base)) return base;
  return 'audio/webm';
}

function sanitizeVoiceList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const clean = item.replace(/[\r\n\t]+/g, ' ').trim().slice(0, MAX_LIST_ITEM_LENGTH);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= MAX_LIST_ITEMS) break;
  }
  return out;
}

function sanitizeVoiceTime(raw: unknown): string {
  const clean = String(raw || '').trim();
  const match = clean.match(/^(\d{1,2}):(\d{1,2})$/);
  if (!match) return '';
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return '';
  }
  if (h === 0 && m === 0) return '';
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function stripDataUrlPrefix(raw: string): string {
  const trimmed = raw.trim();
  const commaIdx = trimmed.indexOf(',');
  if (trimmed.startsWith('data:') && commaIdx !== -1) {
    return trimmed.slice(commaIdx + 1).trim();
  }
  return trimmed;
}

function stripJsonCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return match ? match[1].trim() : trimmed;
}

function normalizeParsedVoiceResponse(raw: unknown): {
  intent: 'depart' | 'return';
  repName: string;
  vehicles: Array<{text: string; quantity: number | null; unit: string | null}>;
  destination: string;
  client: string;
  departedAt: string;
  returnedAt: string;
} {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const intent: 'depart' | 'return' = obj.intent === 'return' ? 'return' : 'depart';
  const repName = typeof obj.repName === 'string' ? obj.repName.trim() : '';
  const destination = typeof obj.destination === 'string' ? obj.destination.trim() : '';
  const client = typeof obj.client === 'string' ? obj.client.trim() : '';
  const departedAt = sanitizeVoiceTime(obj.departedAt);
  const returnedAt = sanitizeVoiceTime(obj.returnedAt);

  const rawVehicles = Array.isArray(obj.vehicles) ? obj.vehicles : [];
  const vehicles: Array<{text: string; quantity: number | null; unit: string | null}> = [];
  for (const v of rawVehicles) {
    if (!v || typeof v !== 'object') continue;
    const rec = v as Record<string, unknown>;
    const text = typeof rec.text === 'string' ? rec.text.trim() : '';
    const qtyNum =
      intent === 'return' &&
      typeof rec.quantity === 'number' &&
      Number.isFinite(rec.quantity) &&
      rec.quantity >= 0
        ? rec.quantity
        : null;
    const unitClean =
      qtyNum !== null && typeof rec.unit === 'string' && rec.unit.trim() ? rec.unit.trim() : null;
    if (!text && qtyNum === null) continue;
    vehicles.push({
      text,
      quantity: qtyNum,
      unit: qtyNum !== null ? unitClean : null,
    });
    if (vehicles.length >= MAX_PARSED_VEHICLES) break;
  }

  return {
    intent,
    repName,
    vehicles,
    destination,
    client,
    departedAt,
    returnedAt,
  };
}

const VOICE_LIST_SYSTEM_INSTRUCTION = `أنت محلل قوائم حركات آخر اليوم لمناديب جمع زيت الطعام باللهجة المصرية.
المستخدم هيبعت لك نص فيه عدة سطور، كل سطر يمثل حركة واحدة مستقلة.
أخرج JSON مطابقًا للمخطط المحدد فقط بدون أي شرح إضافي.

قواعد التحليل الإجبارية:
1) كل سطر غير فارغ = حركة واحدة مستقلة في مصفوفة movements بنفس الترتيب. الحقول ممكن تكون مفصولة بشرطة "-" أو "—" أو فاصلة أو كلمات "العميل" / "اتحرك" / "رجع" زي ما هو مكتوب.
2) repName: اسم المندوب من السطر نفسه فقط. ممنوع تعتمد على أي حساب مستخدم مسجّل أو تخترع مندوب. لو مفيش اسم مندوب مكتوب في السطر، سيبه "".
3) vehicles:
- كل عربية في السطر في عنصر مستقل (بحد أقصى 4 لكل حركة).
- حقل text: نص العربية الحرفي زي ما اتكتب (مثل: "فنطاس"، "جامبو عبد الرؤوف"، "فنطاس محمود"، "فنطاس 50 طن") بدون تأليف نوع أو رقم لوحة.
- مهم جدًا: أي سعة زي "50 طن" أو "20 طن" جوه نص العربية تفضل جوه text ومش كمية متسلمة.
- الكميات (quantity وunit) بتيجي في سطر الرجوع بس لما تتقال مع فعل زي (جاب / نزل / حمّل / سلّم). لو مفيش كمية متسلمة، خلي quantity وunit فاضيين.
4) destination وclient:
- destination: الوجهة/المكان بدون اسم العميل وبدون اسم العربية. لو مش مكتوبة سيبها "".
- client: اسم العميل لو مكتوب. لو مش مكتوب سيبه "".
5) الوقت والحالة:
- departedAt وreturnedAt بصيغة 24 ساعة HH:mm (حوّل الأرقام العربية ٠-٩ لأرقام إنجليزية 0-9).
- الوقت اللي مش مكتوب يفضل فاضي "". ممنوع اختراع أي وقت (ممنوع 0:0 أو 00:00) أو أي كمية.
- لو فيه "رجع ١٩:٤٧" أو أي وقت رجوع → closed: true واكتب الوقت في returnedAt.
- لو فيه "مش مسجل" أو "لسه مرجعش" أو مفيش وقت رجوع → closed: false و returnedAt: "".`;

const VOICE_LIST_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    movements: {
      type: 'array',
      description: 'قائمة الحركات المستخرجة، كل سطر حركة واحدة',
      items: {
        type: 'object',
        properties: {
          repName: {
            type: 'string',
            description: 'اسم المندوب من السطر نفسه أو نص فارغ',
          },
          vehicles: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                text: {
                  type: 'string',
                  description: 'نص العربية بالحرف شاملة السعة لو ذكرت',
                },
                quantity: {
                  type: 'number',
                  description: 'الكمية المستلمة في حالة الرجوع فقط، ولا تُملأ بسعة العربية',
                },
                unit: {
                  type: 'string',
                  description: 'وحدة الكمية المستلمة في حالة الرجوع فقط',
                },
              },
              required: ['text'],
            },
          },
          destination: {
            type: 'string',
            description: 'الوجهة بدون اسم العميل وبدون العربية أو نص فارغ',
          },
          client: {
            type: 'string',
            description: 'اسم العميل أو نص فارغ',
          },
          departedAt: {
            type: 'string',
            description: 'وقت التحرك بصيغة HH:mm بنظام 24 ساعة أو نص فارغ',
          },
          returnedAt: {
            type: 'string',
            description: 'وقت الرجوع بصيغة HH:mm بنظام 24 ساعة أو نص فارغ',
          },
          closed: {
            type: 'boolean',
            description: 'true لو فيه وقت رجوع، false لو لسه مرجعش أو مفيش وقت رجوع',
          },
        },
        required: [
          'repName',
          'vehicles',
          'destination',
          'client',
          'departedAt',
          'returnedAt',
          'closed',
        ],
      },
    },
  },
  required: ['movements'],
};

function normalizeParsedVoiceListResponse(raw: unknown): {
  movements: Array<{
    repName: string;
    vehicles: Array<{text: string; quantity: number | null; unit: string | null}>;
    destination: string;
    client: string;
    departedAt: string;
    returnedAt: string;
    closed: boolean;
  }>;
} {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const rawList = Array.isArray(obj.movements) ? obj.movements : [];
  const movements: Array<{
    repName: string;
    vehicles: Array<{text: string; quantity: number | null; unit: string | null}>;
    destination: string;
    client: string;
    departedAt: string;
    returnedAt: string;
    closed: boolean;
  }> = [];

  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const repName = typeof rec.repName === 'string' ? rec.repName.trim() : '';
    const destination = typeof rec.destination === 'string' ? rec.destination.trim() : '';
    const client = typeof rec.client === 'string' ? rec.client.trim() : '';
    const departedAt = sanitizeVoiceTime(rec.departedAt);
    const returnedAt = sanitizeVoiceTime(rec.returnedAt);
    const closed = returnedAt !== '';

    const rawVehicles = Array.isArray(rec.vehicles) ? rec.vehicles : [];
    const vehicles: Array<{text: string; quantity: number | null; unit: string | null}> = [];
    for (const v of rawVehicles) {
      if (!v || typeof v !== 'object') continue;
      const vr = v as Record<string, unknown>;
      const text = typeof vr.text === 'string' ? vr.text.trim() : '';
      const qtyNum =
        closed &&
        typeof vr.quantity === 'number' &&
        Number.isFinite(vr.quantity) &&
        vr.quantity >= 0
          ? vr.quantity
          : null;
      const unitClean =
        qtyNum !== null && typeof vr.unit === 'string' && vr.unit.trim() ? vr.unit.trim() : null;
      if (!text && qtyNum === null) continue;
      vehicles.push({
        text,
        quantity: qtyNum,
        unit: qtyNum !== null ? unitClean : null,
      });
      if (vehicles.length >= MAX_PARSED_VEHICLES) break;
    }

    movements.push({
      repName,
      vehicles,
      destination,
      client,
      departedAt,
      returnedAt: closed ? returnedAt : '',
      closed,
    });
    if (movements.length >= MAX_PARSED_LIST_MOVEMENTS) break;
  }

  return {movements};
}

let cachedGeminiClient: GoogleGenAI | null = null;
let cachedGeminiKey = '';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = String(process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;
  if (!cachedGeminiClient || cachedGeminiKey !== apiKey) {
    cachedGeminiKey = apiKey;
    cachedGeminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {headers: {'User-Agent': 'aistudio-build'}},
    });
  }
  return cachedGeminiClient;
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production';

  app.use(express.json({limit: '15mb'}));

  // Server-side proxy for Google Apps Script to avoid iframe/CSP/JSONP issues in preview & web
  app.get('/api/sheets', async (req, res) => {
    try {
      const params = new URLSearchParams();
      for (const [key, val] of Object.entries(req.query)) {
        if (key === 'callback') continue;
        if (Array.isArray(val)) {
          if (val[0] !== undefined) params.set(key, String(val[0]));
        } else if (val !== undefined) {
          params.set(key, String(val));
        }
      }
      const targetUrl = `${SHEET_URL}?${params.toString()}`;
      const upstream = await fetch(targetUrl, {
        method: 'GET',
        redirect: 'follow',
        headers: {
          Accept: 'application/json, text/plain, */*',
        },
      });
      const text = await upstream.text();
      try {
        const json = JSON.parse(text);
        res.status(upstream.ok ? 200 : upstream.status).json(json);
      } catch {
        res.status(502).json({
          ok: false,
          error: 'استجابة غير صالحة من Google Apps Script.',
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      res.status(502).json({
        ok: false,
        error: `تعذر الاتصال بخدمة Google Sheets: ${msg}`,
      });
    }
  });

  app.post('/api/sheets', async (req, res) => {
    try {
      const bodyStr = JSON.stringify(req.body || {});
      const upstream = await fetch(SHEET_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8',
        },
        body: bodyStr,
        redirect: 'follow',
      });
      // Google Apps Script doPost returns 302 -> 200 "OK"
      if (!upstream.ok && upstream.status >= 400) {
        return res.status(502).json({
          ok: false,
          error: `Google Sheets HTTP ${upstream.status}`,
        });
      }
      return res.json({ok: true, sent: true});
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(502).json({
        ok: false,
        error: `تعذر الإرسال إلى Google Sheets: ${msg}`,
      });
    }
  });

  app.post('/api/parse-voice', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      return res.status(502).json({
        ok: false,
        error: 'خدمة تحليل الصوت غير متاحة حاليًا.',
      });
    }

    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const rawAudio = typeof body.audioBase64 === 'string' ? stripDataUrlPrefix(body.audioBase64) : '';
      const rawTranscript =
        typeof body.transcript === 'string' ? body.transcript.trim().slice(0, MAX_TRANSCRIPT_LENGTH) : '';

      if (rawAudio.length > MAX_AUDIO_BASE64_LENGTH) {
        return res.status(400).json({
          ok: false,
          error: 'حجم التسجيل الصوتي أكبر من المسموح.',
        });
      }

      if (!rawAudio && !rawTranscript) {
        return res.status(400).json({
          ok: false,
          error: 'مفيش صوت أو نص لتحليله.',
        });
      }

      const listsRaw = body.lists && typeof body.lists === 'object' ? body.lists : {};
      const repsList = sanitizeVoiceList(listsRaw.reps);
      const clientsList = sanitizeVoiceList(listsRaw.clients);
      const placesList = sanitizeVoiceList(listsRaw.places);

      const refLines: string[] = [];
      if (repsList.length > 0) {
        refLines.push(`قائمة المناديب (للتدقيق الإملائي فقط لو اتنطق الاسم فعلاً): ${repsList.join('، ')}`);
      }
      if (clientsList.length > 0) {
        refLines.push(`قائمة العملاء (للتدقيق الإملائي فقط لو اتنطق العميل فعلاً): ${clientsList.join('، ')}`);
      }
      if (placesList.length > 0) {
        refLines.push(`قائمة الأماكن (للتدقيق الإملائي فقط لو اتنطق المكان فعلاً): ${placesList.join('، ')}`);
      }
      const refText = refLines.length > 0 ? `\n\n${refLines.join('\n')}` : '';

      let inputContent: Array<
        | {type: 'audio'; mime_type: string; data: string}
        | {type: 'text'; text: string}
      >;

      if (rawAudio) {
        if (!/^[A-Za-z0-9+/=\s]+$/.test(rawAudio)) {
          return res.status(400).json({
            ok: false,
            error: 'بيانات الصوت غير صالحة.',
          });
        }
        const safeMime = sanitizeVoiceMimeType(body.mimeType);
        inputContent = [
          {
            type: 'audio',
            mime_type: safeMime,
            data: rawAudio.replace(/\s+/g, ''),
          },
          {
            type: 'text',
            text: `استمع للتسجيل الصوتي باللهجة المصرية واستخرج بيانات الحركة بدقة بصيغة JSON.${refText}`,
          },
        ];
      } else {
        inputContent = [
          {
            type: 'text',
            text: `حلّل الجملة التالية باللهجة المصرية واستخرج بيانات الحركة بدقة بصيغة JSON:\n«${rawTranscript}»${refText}`,
          },
        ];
      }

      let timeoutHandle: ReturnType<typeof setTimeout> | null = null;
      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutHandle = setTimeout(() => {
          reject(new Error('timeout'));
        }, GEMINI_TIMEOUT_MS);
      });

      const interaction = await Promise.race([
        ai.interactions.create({
          model: 'gemini-3.5-flash-lite',
          input: inputContent,
          system_instruction: VOICE_SYSTEM_INSTRUCTION,
          generation_config: {thinking_level: 'minimal'},
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: VOICE_RESPONSE_SCHEMA,
          },
          store: false,
        }),
        timeoutPromise,
      ]).finally(() => {
        if (timeoutHandle) clearTimeout(timeoutHandle);
      });

      const rawText = interaction.output_text ? stripJsonCodeFences(interaction.output_text) : '';
      if (!rawText) {
        return res.status(502).json({
          ok: false,
          error: 'تعذر تحليل الصوت حاليًا.',
        });
      }

      const parsedJson = JSON.parse(rawText);
      const normalized = normalizeParsedVoiceResponse(parsedJson);
      return res.status(200).json(normalized);
    } catch {
      return res.status(502).json({
        ok: false,
        error: 'تعذر تحليل الصوت حاليًا.',
      });
    }
  });

  app.post('/api/parse-voice-list', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      return res.status(502).json({
        ok: false,
        error: 'خدمة تحليل القائمة غير متاحة حاليًا.',
      });
    }

    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const rawText = typeof body.text === 'string' ? body.text.trim() : '';

      if (!rawText) {
        return res.status(400).json({
          ok: false,
          error: 'مفيش قائمة لتحليلها.',
        });
      }

      if (rawText.length > MAX_LIST_TEXT_LENGTH) {
        return res.status(400).json({
          ok: false,
          error: 'حجم القائمة أكبر من المسموح.',
        });
      }

      const listsRaw = body.lists && typeof body.lists === 'object' ? body.lists : {};
      const repsList = sanitizeVoiceList(listsRaw.reps);
      const clientsList = sanitizeVoiceList(listsRaw.clients);
      const placesList = sanitizeVoiceList(listsRaw.places);

      const refLines: string[] = [];
      if (repsList.length > 0) {
        refLines.push(`قائمة المناديب (للتدقيق الإملائي فقط لو الاسم مكتوب فعلاً): ${repsList.join('، ')}`);
      }
      if (clientsList.length > 0) {
        refLines.push(`قائمة العملاء (للتدقيق الإملائي فقط لو العميل مكتوب فعلاً): ${clientsList.join('، ')}`);
      }
      if (placesList.length > 0) {
        refLines.push(`قائمة الأماكن (للتدقيق الإملائي فقط لو المكان مكتوب فعلاً): ${placesList.join('، ')}`);
      }
      const refText = refLines.length > 0 ? `\n\n${refLines.join('\n')}` : '';

      let timeoutHandle: ReturnType<typeof setTimeout> | null = null;
      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutHandle = setTimeout(() => {
          reject(new Error('timeout'));
        }, GEMINI_LIST_TIMEOUT_MS);
      });

      const interaction = await Promise.race([
        ai.interactions.create({
          model: 'gemini-3.5-flash-lite',
          input: [
            {
              type: 'text',
              text: `حلّل قائمة الحركات التالية (كل سطر حركة واحدة) بصيغة JSON:\n\n${rawText}${refText}`,
            },
          ],
          system_instruction: VOICE_LIST_SYSTEM_INSTRUCTION,
          generation_config: {thinking_level: 'minimal'},
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: VOICE_LIST_RESPONSE_SCHEMA,
          },
          store: false,
        }),
        timeoutPromise,
      ]).finally(() => {
        if (timeoutHandle) clearTimeout(timeoutHandle);
      });

      const outputText = interaction.output_text ? stripJsonCodeFences(interaction.output_text) : '';
      if (!outputText) {
        return res.status(502).json({
          ok: false,
          error: 'تعذر تحليل القائمة حاليًا.',
        });
      }

      const parsedJson = JSON.parse(outputText);
      const normalized = normalizeParsedVoiceListResponse(parsedJson);
      return res.status(200).json(normalized);
    } catch {
      return res.status(502).json({
        ok: false,
        error: 'تعذر تحليل القائمة حاليًا.',
      });
    }
  });

  if (!isProd) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        return next();
      }
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`TAGADDOD Fleet server running at http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
