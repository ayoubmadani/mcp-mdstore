import { Injectable } from '@nestjs/common';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { MdstoreApiError, MdstoreClient } from '../mdstore/mdstore.client';
import { toToolResult } from './tool-result';

const KINDS = ['logo', 'favicon', 'hero', 'heroMobile', 'products', 'product', 'category', 'section', 'other'] as const;

// صور التاجر: الاستمارة في المحادثة لا ترفع ملفات، فنعطيه رابط صفحة رفع بمجلدات (مع QR للهاتف)،
// ثم نقرأ ما رفعه — ونرى الصور نفسها (مصغّرة) لنجمعها في منتجات ونقترح الأسماء والأوصاف.
@Injectable()
export class UploadsTool {
  constructor(private readonly mdstore: MdstoreClient) {}

  register(server: McpServer, apiKey: string) {
    server.registerTool(
      'create_upload_link',
      {
        title: 'رابط رفع الصور',
        description:
          'ينشئ رابط صفحة يرفع منها التاجر صوره (من الهاتف أو الحاسوب، وفيها رمز QR لفتحها على الهاتف). التاجر يرفع فقط ولا ينشئ مجلدات. ' +
          'purpose="store" (افتراضي، مرحلة صور المتجر): 4 خانات بصورة واحدة لكل منها — الشعار (logo)، الشعار الصغير (favicon)، الغلاف (hero)، غلاف الهاتف (heroMobile). ' +
          'بعد «انتهيت»: list_uploads ثم update_store (logoUrl, faviconUrl, heroImageUrl, heroMobileImageUrl). ' +
          'purpose="products" (بعد التصميم): مجلد واحد لكل صور المنتجات دفعة واحدة — أنت تجمعها لاحقاً. ' +
          'folders (اختياري) يستبدل الخانات: logo/favicon/hero/heroMobile بصورة واحدة · products · product (منتج واحد: أول صورة = الرئيسية) · category · section · other. ' +
          'أعطِ التاجر الرابط (url) واطلب منه أن يقول «انتهيت». احتفظ بـ token لـ list_uploads.',
        inputSchema: {
          storeId: z.string().uuid().describe('معرّف المتجر'),
          purpose: z.enum(['store', 'products']).optional().describe('store = صور المتجر (افتراضي) · products = صور المنتجات'),
          folders: z.array(z.object({ name: z.string().min(1).max(60), kind: z.enum(KINDS) })).max(40).optional().describe('المجلدات المجهزة مسبقاً بالترتيب'),
          hours: z.number().int().min(1).max(72).optional().describe('مدة صلاحية الرابط بالساعات (افتراضياً 24)'),
        },
      },
      ({ storeId, purpose, folders, hours }) => toToolResult(() => this.mdstore.createUploadLink(apiKey, storeId, purpose, folders, hours)),
    );

    server.registerTool(
      'list_uploads',
      {
        title: 'الصور المرفوعة',
        description:
          'ما رفعه التاجر في رابط الرفع، مرتباً بالمجلدات (id و url لكل صورة؛ في مجلد منتج أول صورة = الرئيسية). ' +
          'see=true يعيد الصور نفسها مصغّرة (12 في كل مرة؛ next = offset التالي) لتراها: لتجميع صور مجلد products في منتجات، أو لاقتراح الاسم والوصف. ' +
          'روابط url تُستعمل مباشرة في create_product (images) و update_store (الشعار/الغلاف) و edit_store_design.',
        inputSchema: {
          storeId: z.string().uuid().describe('معرّف المتجر'),
          token: z.string().min(10).describe('token من create_upload_link'),
          see: z.boolean().optional().describe('true = أرني الصور مصغّرة'),
          folderId: z.string().optional().describe('مع see: مجلد واحد فقط'),
          offset: z.number().int().min(0).optional().describe('مع see: من أي صورة نبدأ'),
        },
      },
      async ({ storeId, token, see, folderId, offset }): Promise<CallToolResult> => {
        if (!see) return toToolResult(() => this.mdstore.listUploads(apiKey, storeId, token));
        try {
          const r = await this.mdstore.uploadThumbs(apiKey, storeId, token, folderId, offset ?? 0);
          const content: CallToolResult['content'] = [{
            type: 'text',
            text: JSON.stringify({ total: r.total, offset: r.offset, next: r.next, note: 'كل صورة تسبقها بطاقة نصية بمعرّفها ومجلدها' }),
          }];
          for (const it of r.items ?? []) {
            content.push({ type: 'text', text: `id=${it.id} · المجلد: ${it.folder} (${it.folderId}) · ${it.url}` });
            content.push({ type: 'image', data: it.data, mimeType: it.mimeType });
          }
          return { content };
        } catch (err) {
          if (err instanceof MdstoreApiError) return { isError: true, content: [{ type: 'text', text: err.message }] };
          throw err;
        }
      },
    );

    server.registerTool(
      'organize_uploads',
      {
        title: 'تجميع الصور في مجلدات',
        description:
          'ينقل الصور إلى مجلدات (منتج لكل مجموعة) بالترتيب المعطى — أول صورة = الرئيسية. استدعه بعد أن عرضت التجميع المقترح على التاجر ووافق عليه. ' +
          'المجلدات الجديدة تظهر فوراً في صفحة الرفع. folderId = نقل إلى مجلد موجود بدل إنشاء جديد.',
        inputSchema: {
          storeId: z.string().uuid().describe('معرّف المتجر'),
          token: z.string().min(10).describe('token من create_upload_link'),
          groups: z.array(z.object({
            name: z.string().min(1).max(60).describe('اسم المنتج/المجلد'),
            kind: z.enum(KINDS).optional().describe('افتراضياً product'),
            imageIds: z.array(z.string().uuid()).min(1).max(30),
            folderId: z.string().optional(),
          })).min(1).max(60),
        },
      },
      ({ storeId, token, groups }) => toToolResult(() => this.mdstore.organizeUploads(apiKey, storeId, token, groups)),
    );
  }
}
