import { Injectable } from '@nestjs/common';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { MdstoreClient } from '../mdstore/mdstore.client';
import { toToolResult } from './tool-result';

// أدوات مدير المنصة — تُسجَّل فقط لمفتاح mdsa_ (لا تظهر أبداً لمفتاح تاجر).
// كل عملية تعديل تطلب PIN جديداً: الأداة ترجع أولاً أسماء الرموز، والمدير يعطي الرقم لـ Claude.
// Sweet Delights Pastry Theme → sweet-delights-pastry-theme
const slugify = (name: string) => {
  const base = name.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return base.endsWith('-theme') || base === 'theme' ? base : `${base}-theme`;
};

const PIN_FIELDS = {
  pin: z.string().regex(/^\d{6}$/).optional().describe('رمز PIN من 6 أرقام يعطيه المستخدم لهذا التحدّي'),
  challenge_token: z.string().optional().describe('التوكن الذي أرجعته الأداة في الاستدعاء الأول'),
};
const PIN_HELP =
  'يحتاج PIN جديداً: استدعِ الأداة أولاً بدون pin و challenge_token فترجع أسماء الرموز؛ اعرض التغيير على المستخدم ' +
  'واطلب الـ PIN (لا تخمّنه)، ثم أعد الاستدعاء بنفس البيانات مع pin و challenge_token.';

@Injectable()
export class AdminThemesTool {
  constructor(private readonly mdstore: MdstoreClient) {}

  register(server: McpServer, apiKey: string) {
    server.registerTool(
      'admin_list_niches',
      {
        title: 'المجالات (أدمن)',
        description:
          'يعرض المجالات المترجمة (id، slug، أيقونة، الاسم بالعربية والفرنسية والإنجليزية). ' +
          'كل ثيم له مجال أساسي واحد (nicheId، أو بلا مجال = «عام» يناسب كل المتاجر) ومجالات ثانوية يناسبها أيضاً (secondaryNicheIds، بلا حد). ' +
          'التاجر يرى أولاً الثيمات المصممة لمجال متجره ثم التي تناسبه، فاختر بدقة.',
        inputSchema: {},
      },
      () => toToolResult(() => this.mdstore.adminListNiches(apiKey)),
    );

    // خطوتان: بدون PIN ← تحدٍّ (والتغيير المطلوب للعرض)، ومع PIN ← تنفيذ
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
      'admin_upsert_niche',
      {
        title: 'إنشاء مجال أو تعديله (أدمن)',
        description:
          'ينشئ مجالاً جديداً (niche) بالـ slug والاسم بالعربية والفرنسية والإنجليزية وأيقونة إيموجي؛ ' +
          'إن كان الـ slug موجوداً يعدّل أسماءه وأيقونته. استدعِ admin_list_niches أولاً حتى لا تكرر مجالاً موجوداً. ' + PIN_HELP,
        inputSchema: {
          slug: z.string().regex(/^[a-z0-9]+(?:-{1,2}[a-z0-9]+)*$/).max(80).describe('مثال: ecommerce'),
          name_ar: z.string().min(1).max(100),
          name_fr: z.string().min(1).max(100),
          name_en: z.string().min(1).max(100),
          icon: z.string().min(1).max(60).describe('إيموجي، مثال: 🛒'),
          ...PIN_FIELDS,
        },
      },
      ({ pin, challenge_token, ...niche }) =>
        withPin('admin_upsert_niche', niche, pin, challenge_token, (p, t) => this.mdstore.adminUpsertNiche(apiKey, niche, p, t)),
    );

    server.registerTool(
      'admin_list_plans',
      {
        title: 'خطط الاشتراك (أدمن)',
        description: 'يعرض خطط الاشتراك: id، الاسم، السعر الشهري والسنوي، مفعّلة أم لا، والحدود (features).',
        inputSchema: {},
      },
      () => toToolResult(() => this.mdstore.adminListPlans(apiKey)),
    );

    server.registerTool(
      'admin_update_plan',
      {
        title: 'تعديل خطة (أدمن)',
        description:
          'يعدّل خطة اشتراك: الأسعار، التفعيل، و/أو الحدود. features جزئية — يُغيَّر فقط ما تمرّره ' +
          '(storeNumber، productNumber، productImagesNumber، totalImagesNumber، landingPageNumber، domainNumber، maxMembers، aliexpressImportsPerDay، shippingProfileNumber، imagePagesPerMonth، ' +
          'pixelFacebookNumber، pixelTiktokNumber، isNtfy، codeThemes (ثيم بالكود)، commission). يؤثر على كل المشتركين في الخطة. ' + PIN_HELP,
        inputSchema: {
          planId: z.string().uuid().describe('من admin_list_plans'),
          monthlyPrice: z.number().min(0).optional(),
          yearlyPrice: z.number().min(0).optional(),
          isActive: z.boolean().optional(),
          features: z
            .object({
              storeNumber: z.number().int().min(0).optional(),
              productNumber: z.number().int().min(0).optional(),
              productImagesNumber: z.number().int().min(0).optional(),
              totalImagesNumber: z.number().int().min(0).optional(),
              landingPageNumber: z.number().int().min(0).optional(),
              domainNumber: z.number().int().min(0).optional(),
              maxMembers: z.number().int().min(0).optional().describe('أعضاء الفريق (مستخدمون مختلفون عبر كل متاجر المالك) — 0 = لا مشاركة'),
              shippingProfileNumber: z.number().int().min(1).optional().describe('حسابات الشحن (مجموعات أسعار التوصيل) شاملاً الافتراضي — 1 = الافتراضي فقط'),
              imagePagesPerMonth: z.number().int().min(0).optional().describe('صفحات الصور بالذكاء الاصطناعي شهرياً — 0 = غير متاحة'),
              aliexpressImportsPerDay: z.number().int().min(0).optional().describe('منتجات يمكن جلبها من AliExpress في اليوم (بتوقيت الجزائر) — 0 = غير متاح'),
              pixelFacebookNumber: z.number().int().min(0).optional(),
              pixelTiktokNumber: z.number().int().min(0).optional(),
              isNtfy: z.boolean().optional(),
              codeThemes: z.boolean().optional(),
              commission: z.number().min(0).optional(),
            })
            .optional(),
          ...PIN_FIELDS,
        },
      },
      ({ planId, pin, challenge_token, ...changes }) =>
        withPin('admin_update_plan', { planId, ...changes }, pin, challenge_token,
          (p, t) => this.mdstore.adminUpdatePlan(apiKey, planId, changes, p, t)),
    );

    server.registerTool(
      'admin_request_pin',
      {
        title: 'طلب تحدّي PIN (أدمن)',
        description:
          'يرجع أسماء الرموز (مثل ZZMMHH) و challenge_token لعملية أدمن واحدة. استعمله قبل admin_publish_theme_code ' +
          '(حتى لا يُرسل الكود الكبير مرتين). اطلب الـ PIN من المستخدم — لا تخمّنه. صالح 5 دقائق ولعملية واحدة.',
        inputSchema: {},
      },
      () => toToolResult(() => this.mdstore.adminPinChallenge(apiKey)),
    );

  }
}
