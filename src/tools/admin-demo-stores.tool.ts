import { Injectable } from '@nestjs/common';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { MdstoreClient } from '../mdstore/mdstore.client';
import { toToolResult } from './tool-result';

// أدوات مدير المنصة للمتاجر التجريبية (المنسوخة من وادكنيس قبل موافقة التاجر) — لمفتاح mdsa_ فقط.
// القراءة بلا PIN، وكل تعديل بـ PIN جديد. حذف المتجر كله غير متاح هنا (من لوحة الأدمن فقط).

const PIN_FIELDS = {
  pin: z.string().regex(/^\d{6}$/).optional().describe('رمز PIN من 6 أرقام يعطيه المستخدم لهذا التحدّي'),
  challenge_token: z.string().optional().describe('التوكن الذي أرجعته الأداة في الاستدعاء الأول'),
};
const PIN_HELP =
  'يحتاج PIN جديداً: استدعِ الأداة أولاً بدون pin و challenge_token فترجع اسم التحدّي؛ اعرض التغيير على المستخدم ' +
  'واطلب الـ PIN (لا تخمّنه)، ثم أعد الاستدعاء بنفس البيانات مع pin و challenge_token.';

const storeId = z.string().uuid().describe('من admin_list_demo_stores');
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/).describe('لون hex مثل #4f46e5');
const httpsUrl = z.string().url().nullable();

@Injectable()
export class AdminDemoStoresTool {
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
    const write = (tool: string, id: string, action: string, body: Record<string, unknown>, pin?: string, token?: string) =>
      withPin(tool, { storeId: id, ...body }, pin, token, (p, t) => this.mdstore.adminDemoStoreWrite(apiKey, id, action, body, p, t));

    server.registerTool(
      'admin_list_demo_stores',
      {
        title: 'المتاجر التجريبية (أدمن)',
        description:
          'يعرض المتاجر التجريبية: id، الاسم، الرابط، عدد المنتجات، تاريخ الانتهاء، والحالة ' +
          '(demo = تجريبي بلا بريد، waiting = مربوط ببريد ينتظر تسجيل صاحبه، claimed = انتقل لصاحبه ولم يعد تجريبياً).',
        inputSchema: {},
      },
      () => toToolResult(() => this.mdstore.adminListDemoStores(apiKey)),
    );

    server.registerTool(
      'admin_list_demo_themes',
      {
        title: 'ثيمات المتاجر التجريبية (أدمن)',
        description: 'الثيمات المسموحة للمتجر التجريبي (ثيمات خطة E com) — استعمل id منها في admin_update_demo_store.themeId.',
        inputSchema: {},
      },
      () => toToolResult(() => this.mdstore.adminListDemoThemes(apiKey)),
    );

    server.registerTool(
      'admin_create_demo_store',
      {
        title: 'إنشاء متجر تجريبي بمنتجاته (أدمن)',
        description:
          'ينشئ متجراً تجريبياً لتاجر لم يسجّل بعد (7 أيام، غير مفعّل حتى تفعّله بـ admin_update_demo_store.isActive). ' +
          'المنتجات حقيقية فقط من صفحات التاجر العامة (وادكنيس، إنستغرام، فيسبوك، موقعه): لا تخترع منتجاً ولا سعراً ولا صورة — ' +
          'منتج بلا سعر معروف أرسله بلا price فيُنشأ مخفياً حتى يكتب التاجر سعره. الصور روابط https تُنسخ إلى خوادمنا (قد يستغرق دقائق). ' +
          'prospectId (من admin_list_prospects) يربط المتجر بالعميل وتصبح رسالته برابط متجره. ' +
          'لمتجر وادكنيس كامل فضّل زر الاستيراد في الأدمن (يجلب كل المنتجات من متصفح الأدمن). ' + PIN_HELP,
        inputSchema: {
          store: z.object({
            name: z.string().min(1).max(100),
            subdomain: z.string().regex(/^[a-z0-9][a-z0-9-]{1,46}[a-z0-9]$/).optional().describe('اختياري؛ يُشتق من الاسم'),
            logo: z.string().url().optional().describe('رابط https لشعاره الحقيقي (صورة حسابه في وادكنيس/إنستغرام/فيسبوك) — يُنسخ إلى خوادمنا'),
            cover: z.string().url().optional().describe('رابط https لصورة الغلاف (واجهة المتجر): غلاف صفحته أو صورة عريضة حقيقية لمحله/منتجاته — تُنسخ إلى خوادمنا'),
            primaryColor: hex.optional(),
            secondaryColor: hex.optional(),
            contact: z.object({
              phone: z.string().optional(), whatsapp: z.string().optional(), email: z.string().email().optional(),
              wilaya: z.string().optional(), address: z.string().optional(),
            }).optional(),
          }),
          themeId: z.string().uuid().optional().describe('من admin_list_demo_themes'),
          language: z.enum(['ar', 'fr', 'en']).optional().describe('لغة المتجر، الافتراضي ar'),
          email: z.string().email().optional().describe('بريد التاجر إن عُرف — ينتقل إليه المتجر عند تسجيله'),
          prospectId: z.string().uuid().optional(),
          products: z.array(z.object({
            title: z.string().min(1).max(250),
            description: z.string().max(20000).optional().describe('HTML أو نص'),
            price: z.number().positive().optional().describe('دج؛ بلا سعر = منتج مخفي'),
            oldPrice: z.number().positive().optional().describe('السعر قبل التخفيض (أكبر من price)'),
            images: z.array(z.string().url()).max(6).optional().describe('https، الأولى هي الرئيسية'),
          })).min(1).max(60),
          ...PIN_FIELDS,
        },
      },
      ({ pin, challenge_token, ...body }) =>
        withPin('admin_create_demo_store', { store: body.store.name, products: body.products.length, prospectId: body.prospectId }, pin, challenge_token,
          (p, t) => this.mdstore.adminCreateDemoStore(apiKey, body, p, t)),
    );

    server.registerTool(
      'admin_get_demo_store',
      {
        title: 'متجر تجريبي كامل (أدمن)',
        description: 'كل ما يخص المتجر: الإعدادات العامة، الهوية والألوان، الشريط العلوي، الواجهة (hero)، التواصل، التصنيفات، وقائمة المنتجات (السعر، الظهور، عدد الصور). استدعه قبل أي تعديل.',
        inputSchema: { storeId },
      },
      ({ storeId: id }) => toToolResult(() => this.mdstore.adminGetDemoStore(apiKey, id)),
    );

    server.registerTool(
      'admin_get_demo_product',
      {
        title: 'منتج في متجر تجريبي (أدمن)',
        description: 'تفاصيل منتج: الاسم، الوصف (HTML)، السعر، السعر قبل التخفيض، المخزون، الظهور، الشحن المجاني، التصنيف، وروابط الصور بالترتيب.',
        inputSchema: { storeId, productId: z.string().uuid().describe('من admin_get_demo_store.products') },
      },
      ({ storeId: id, productId }) => toToolResult(() => this.mdstore.adminGetDemoProduct(apiKey, id, productId)),
    );

    server.registerTool(
      'admin_update_demo_store',
      {
        title: 'تعديل متجر تجريبي (أدمن)',
        description:
          'يعدّل أقسام المتجر — أرسل فقط ما يتغيّر، والحقول الغائبة تبقى كما هي. ' +
          'isActive=true يفعّل المتجر للزوار. themeId من admin_list_demo_themes. ' + PIN_HELP,
        inputSchema: {
          storeId,
          store: z.object({
            name: z.string().min(1).max(100).optional(),
            subdomain: z.string().regex(/^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$/).optional().describe('النطاق الفرعي (x.mdstore.top)'),
            language: z.enum(['ar', 'fr', 'en']).optional(),
            cart: z.boolean().optional().describe('سلة مشتريات'),
            supportQty: z.boolean().optional().describe('اختيار الكمية'),
            supportFreeShipping: z.boolean().optional(),
            freeShippingMinAmount: z.number().min(0).nullable().optional(),
          }).optional(),
          design: z.object({
            primaryColor: hex.optional(),
            secondaryColor: hex.optional(),
            logoUrl: httpsUrl.optional(),
            faviconUrl: httpsUrl.optional(),
            showStoreName: z.boolean().optional(),
            nameBeforeLogo: z.boolean().optional(),
            bundlesTitle: z.string().max(80).nullable().optional(),
          }).optional(),
          topBar: z.object({ enabled: z.boolean().optional(), text: z.string().max(200).optional(), color: hex.optional() }).optional(),
          hero: z.object({
            title: z.string().max(150).optional(),
            subtitle: z.string().max(300).optional(),
            imageUrl: httpsUrl.optional(),
            mobileImageUrl: httpsUrl.optional(),
          }).optional(),
          contact: z.object({
            phone: z.string().nullable().optional(),
            whatsapp: z.string().nullable().optional(),
            email: z.string().email().nullable().optional(),
            wilaya: z.string().nullable().optional(),
            address: z.string().nullable().optional(),
          }).optional().describe('يستبدل معلومات التواصل كلها: أرسل كل الحقول'),
          themeId: z.string().uuid().nullable().optional(),
          isActive: z.boolean().optional(),
          ...PIN_FIELDS,
        },
      },
      ({ storeId: id, pin, challenge_token, ...changes }) => write('admin_update_demo_store', id, 'update', changes, pin, challenge_token),
    );

    server.registerTool(
      'admin_save_demo_product',
      {
        title: 'تعديل منتج أو إضافته في متجر تجريبي (أدمن)',
        description:
          'مع productId يعدّل المنتج (فقط الحقول المرسلة)، وبدونه ينشئ منتجاً جديداً (name مطلوب). ' +
          'الإظهار (isActive=true) يحتاج سعراً أكبر من 1 دج. images تستبدل كل الصور بالترتيب (https، حتى 12). desc بصيغة HTML. ' + PIN_HELP,
        inputSchema: {
          storeId,
          productId: z.string().uuid().optional().describe('غائب = منتج جديد'),
          name: z.string().min(1).max(250).optional(),
          desc: z.string().max(50000).optional(),
          price: z.number().min(0).optional().describe('دج'),
          priceOriginal: z.number().min(0).nullable().optional().describe('السعر قبل التخفيض'),
          stock: z.number().int().min(0).optional(),
          isActive: z.boolean().optional(),
          shippingFree: z.boolean().optional(),
          categoryId: z.string().uuid().nullable().optional().describe('من admin_get_demo_store.categories؛ null = بلا تصنيف'),
          images: z.array(z.string().url()).max(12).optional(),
          ...PIN_FIELDS,
        },
      },
      ({ storeId: id, pin, challenge_token, ...product }) => write('admin_save_demo_product', id, 'products', product, pin, challenge_token),
    );

    server.registerTool(
      'admin_remove_demo_product',
      {
        title: 'حذف منتج من متجر تجريبي (أدمن)',
        description: 'يحذف منتجاً واحداً من المتجر التجريبي. ' + PIN_HELP,
        inputSchema: { storeId, productId: z.string().uuid(), ...PIN_FIELDS },
      },
      ({ storeId: id, productId, pin, challenge_token }) =>
        write('admin_remove_demo_product', id, `products/${encodeURIComponent(productId)}/remove`, { productId }, pin, challenge_token),
    );

    server.registerTool(
      'admin_save_demo_category',
      {
        title: 'تصنيف في متجر تجريبي (أدمن)',
        description: 'مع categoryId يعيد تسمية التصنيف، وبدونه ينشئ تصنيفاً جديداً. لربط منتج بتصنيف استعمل admin_save_demo_product.categoryId. ' + PIN_HELP,
        inputSchema: { storeId, categoryId: z.string().uuid().optional(), name: z.string().min(1).max(100), ...PIN_FIELDS },
      },
      ({ storeId: id, categoryId, name, pin, challenge_token }) =>
        write('admin_save_demo_category', id, 'categories', { categoryId, name }, pin, challenge_token),
    );

    server.registerTool(
      'admin_remove_demo_category',
      {
        title: 'حذف تصنيف من متجر تجريبي (أدمن)',
        description: 'يحذف تصنيفاً (منتجاته تبقى بلا تصنيف). ' + PIN_HELP,
        inputSchema: { storeId, categoryId: z.string().uuid(), ...PIN_FIELDS },
      },
      ({ storeId: id, categoryId, pin, challenge_token }) =>
        write('admin_remove_demo_category', id, `categories/${encodeURIComponent(categoryId)}/remove`, { categoryId }, pin, challenge_token),
    );

    server.registerTool(
      'admin_copy_demo_images',
      {
        title: 'نسخ صور متجر تجريبي إلى خوادمنا (أدمن)',
        description: 'ينسخ الشعار وصور المنتجات التي ما زالت على روابط خارجية (وادكنيس) إلى تخزين MD Store حتى لا تختفي. ' + PIN_HELP,
        inputSchema: { storeId, ...PIN_FIELDS },
      },
      ({ storeId: id, pin, challenge_token }) => write('admin_copy_demo_images', id, 'copy-images', {}, pin, challenge_token),
    );

    server.registerTool(
      'admin_set_demo_email',
      {
        title: 'ربط متجر تجريبي ببريد صاحبه (أدمن)',
        description: 'يربط المتجر ببريد التاجر: إن كان له حساب مؤكَّد ينتقل إليه فوراً، وإلا ينتقل تلقائياً عند تسجيله وتأكيد بريده. ' + PIN_HELP,
        inputSchema: { storeId, email: z.string().email(), ...PIN_FIELDS },
      },
      ({ storeId: id, email, pin, challenge_token }) => write('admin_set_demo_email', id, 'email', { email }, pin, challenge_token),
    );

    server.registerTool(
      'admin_extend_demo_store',
      {
        title: 'تمديد متجر تجريبي (أدمن)',
        description: 'يجعل انتهاء المتجر التجريبي بعد N يوماً من الآن (1–30، الافتراضي 7). ' + PIN_HELP,
        inputSchema: { storeId, days: z.number().int().min(1).max(30).optional(), ...PIN_FIELDS },
      },
      ({ storeId: id, days, pin, challenge_token }) => write('admin_extend_demo_store', id, 'extend', { days }, pin, challenge_token),
    );
  }
}
