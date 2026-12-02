import { Injectable } from '@nestjs/common';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { MdstoreClient } from '../mdstore/mdstore.client';
import { toToolResult } from './tool-result';

// أدوات مدير المنصة للعملاء المحتملين (نتائج التنقيب) — لمفتاح mdsa_ فقط.
// تظهر في الأدمن (صفحة «العملاء المحتملون»): نسخ الرسالة، واتساب، وإنشاء متجر تجريبي من متجر وادكنيس.
// القراءة بلا PIN، والإضافة والتعديل بـ PIN جديد. الإرسال للتاجر يبقى يدوياً من الأدمن — لا أداة ترسل رسائل.

const PIN_FIELDS = {
  pin: z.string().regex(/^\d{6}$/).optional().describe('رمز PIN من 6 أرقام يعطيه المستخدم لهذا التحدّي'),
  challenge_token: z.string().optional().describe('التوكن الذي أرجعته الأداة في الاستدعاء الأول'),
};
const PIN_HELP =
  'يحتاج PIN جديداً: استدعِ الأداة أولاً بدون pin و challenge_token فترجع اسم التحدّي؛ اعرض التغيير على المستخدم ' +
  'واطلب الـ PIN (لا تخمّنه)، ثم أعد الاستدعاء بنفس البيانات مع pin و challenge_token.';

const STATUSES = ['new', 'check_instagram', 'demo_created', 'sent', 'replied', 'subscribed', 'rejected'] as const;
const STATUS_HELP = 'new = جاهز للتواصل، check_instagram = تحقق من حسابه أولاً، demo_created = متجره التجريبي جاهز، sent = أُرسلت الرسالة، replied = ردّ، subscribed = اشترك، rejected = رفض';

const prospect = z.object({
  name: z.string().min(1).max(200).describe('اسم المتجر/المحل كما يظهر'),
  city: z.string().max(120).optional().describe('المدينة/الحي؛ اتركه فارغاً إن لم يُعرف'),
  rating: z.number().int().min(1).max(5).optional().describe('أولوية العميل 1–5 (الأعلى أولاً)'),
  status: z.enum(STATUSES).optional().describe(`الافتراضي new. ${STATUS_HELP}`),
  contact: z.string().max(100).optional().describe('وسيلة الاتصال كنص (مثل «رسالة عبر وادكنيس») إن لم يوجد هاتف'),
  phone: z.string().max(40).optional().describe('هاتف جزائري بأي صيغة (+213… أو 0…)؛ المحمول يعطي زر واتساب'),
  message: z.string().max(4000).optional().describe('الرسالة المقترحة بالدارجة؛ اكتب m.mdstore.top وسيُستبدل تلقائياً برابط متجره التجريبي عند إنشائه'),
  notes: z.string().max(2000).optional().describe('ما لاحظته (عدد الإعلانات، التقييمات، لا يوجد موقع…)'),
  url: z.string().url().max(1000).optional().describe('رابط المصدر. رابط متجر وادكنيس (/store/<رقم>/…) يسمح بإنشاء متجر تجريبي منه — فضّله على رابط إعلان أو تصنيف'),
});

@Injectable()
export class AdminProspectsTool {
  constructor(private readonly mdstore: MdstoreClient) {}

  register(server: McpServer, apiKey: string) {
    const withPin = (tool: string, preview: unknown, pin: string | undefined, token: string | undefined, run: (pin: string, token: string) => Promise<unknown>) =>
      toToolResult(async () => {
        if (!pin || !token) {
          const { label, challenge_token } = await this.mdstore.adminPinChallenge(apiKey);
          return {
            status: 'pin_required',
            change: preview,
            challenge: label,
            challenge_token,
            instructions: `اعرض التغيير على المستخدم واطلب رمز PIN للتحدّي ${label} (6 أرقام)، ثم أعد استدعاء ${tool} بنفس البيانات مع pin و challenge_token. صالح 5 دقائق.`,
          };
        }
        return run(pin, token);
      });

    server.registerTool(
      'admin_list_prospects',
      {
        title: 'العملاء المحتملون (أدمن)',
        description:
          'يعرض العملاء المحتملين مع عددهم في كل حالة: الاسم، المدينة، الأولوية، الحالة، الهاتف، الرسالة (برابط متجره التجريبي إن وُجد)، ' +
          'رابط واتساب، المتجر التجريبي المرتبط، canCreateDemo (له متجر وادكنيس ولا متجر تجريبي بعد)، needsStoreLink (رابطه ليس رابط متجر). ' +
          'استدعه قبل الإضافة حتى لا تعيد البحث عن نفس التجار.',
        inputSchema: {
          status: z.enum(STATUSES).optional(),
          city: z.string().max(120).optional(),
          q: z.string().max(100).optional().describe('بحث بالاسم أو الهاتف أو الملاحظات'),
        },
      },
      (f) => toToolResult(() => this.mdstore.adminListProspects(apiKey, f)),
    );

    server.registerTool(
      'admin_add_prospects',
      {
        title: 'حفظ نتائج التنقيب (أدمن)',
        description:
          'يحفظ قائمة عملاء محتملين (حتى 500) لتظهر في صفحة «العملاء المحتملون» بالأدمن. ' +
          'نفس العميل لا يتكرر (نفس متجر وادكنيس، أو مكان الخرائط، أو الرابط، أو الهاتف) — يُحدَّث، ولا تُعاد حالة تقدّمت (sent وما بعدها). ' +
          'من له متجر تجريبي منسوخ من نفس متجر وادكنيس يُربط به تلقائياً. لا ترسل أي رسالة للتاجر — الإرسال يدوي من الأدمن. ' + PIN_HELP,
        inputSchema: { items: z.array(prospect).min(1).max(500), ...PIN_FIELDS },
      },
      ({ items, pin, challenge_token }) =>
        withPin('admin_add_prospects', { count: items.length, names: items.map((i) => i.name) }, pin, challenge_token,
          (p, t) => this.mdstore.adminAddProspects(apiKey, items, p, t)),
    );

    server.registerTool(
      'admin_update_prospect',
      {
        title: 'تحديث عميل محتمل (أدمن)',
        description:
          `يغيّر حالة عميل (${STATUS_HELP}) و/أو ملاحظة الأدمن و/أو الرسالة و/أو الهاتف و/أو الرابط ` +
          '(لصق رابط متجره في وادكنيس بدل رابط إعلان يسمح بإنشاء متجر تجريبي له). ' + PIN_HELP,
        inputSchema: {
          id: z.string().uuid().describe('من admin_list_prospects'),
          status: z.enum(STATUSES).optional(),
          adminNote: z.string().max(2000).optional(),
          message: z.string().max(4000).optional(),
          phone: z.string().max(40).optional(),
          url: z.string().url().max(1000).optional(),
          ...PIN_FIELDS,
        },
      },
      ({ id, pin, challenge_token, ...changes }) =>
        withPin('admin_update_prospect', { id, ...changes }, pin, challenge_token, (p, t) => this.mdstore.adminUpdateProspect(apiKey, id, changes, p, t)),
    );
  }
}
