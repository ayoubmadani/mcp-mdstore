import { Injectable } from '@nestjs/common';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { MdstoreClient } from '../mdstore/mdstore.client';
import { toToolResult } from './tool-result';

const VID = z.string().regex(/^v[a-z0-9]{10}$/, 'معرّف نسخة مثل vabc123defg');

// «ثيم بالكود»: Claude يكتب ثيم المتجر كاملاً بالكود (React/TSX) من الصفر. الـ API يبني ويفحص (عزل + بيانات وهمية)
// ويحفظ نسخة مقفلة؛ النشر بموافقة التاجر فقط. متاح حسب خطة التاجر (allowed في الدليل والنسخ).
@Injectable()
export class CodeThemeTool {
  constructor(private readonly mdstore: MdstoreClient) {}

  register(server: McpServer, apiKey: string) {
    server.registerTool(
      'get_code_theme_guide',
      {
        title: 'دليل «ثيم بالكود»',
        description:
          'كل ما تحتاجه لكتابة ثيم متجر بالكود من الصفر: خطوات العمل، شكل الملفات وحدودها، خريطة الروابط (manifest.json)، البيانات المتاحة لكل رابط، ' +
          '@mdstore/sdk (السلة، الطلب، التوصيل)، الممنوعات، مثال، وأنواع TypeScript الكاملة (contractTs). ' +
          'استدعه مرة قبل أول submit_code_theme في المحادثة. allowed=false = غير متاح في خطة التاجر (أخبره أن يرقّي خطته).',
        inputSchema: { storeId: z.string().uuid().describe('معرّف المتجر') },
      },
      ({ storeId }) => toToolResult(() => this.mdstore.codeThemeGuide(apiKey, storeId)),
    );

    server.registerTool(
      'submit_code_theme',
      {
        title: 'إرسال نسخة ثيم بالكود (بناء + فحص)',
        description:
          'يرسل ملفات الثيم كاملة (نسخة جديدة من الصفر، لا تعديل لنسخة سابقة). الخادم يبني ويعرض كل رابط بالعربية والفرنسية ببيانات وهمية. ' +
          'ok=false ← errors: أصلحها كما هي وأعد الإرسال. ok=true ← version.id + previewUrl: أعطِ previewUrl للتاجر ليرى الثيم ببيانات متجره، ' +
          'ولا تنشر قبل موافقته. الزبائن لا يرون شيئاً حتى publish_code_theme. حد الإرسال: 20 في الساعة.',
        inputSchema: {
          storeId: z.string().uuid().describe('معرّف المتجر'),
          files: z.record(z.string(), z.string()).describe('{ "theme.tsx": "...", "manifest.json": "...", "styles.css": "...", "components/Card.tsx": "..." }'),
        },
      },
      ({ storeId, files }) => toToolResult(() => this.mdstore.codeThemeSubmit(apiKey, storeId, files)),
    );

    server.registerTool(
      'list_code_theme_versions',
      {
        title: 'نسخ الثيم بالكود',
        description: 'آخر 10 نسخ (الأحدث أولاً) مع previewUrl لكل نسخة، و active = النسخة المنشورة (null = المتجر على نظام الحاويات)، و allowed = متاح في الخطة.',
        inputSchema: { storeId: z.string().uuid().describe('معرّف المتجر') },
      },
      ({ storeId }) => toToolResult(() => this.mdstore.codeThemeVersions(apiKey, storeId)),
    );

    server.registerTool(
      'publish_code_theme',
      {
        title: 'نشر نسخة ثيم بالكود',
        description:
          'يجعل المتجر يعرض هذه النسخة للزبائن فوراً (أو يرجع لنسخة سابقة). لا تستدعه إلا إذا طلب التاجر النشر صراحة بعد أن رأى previewUrl. ' +
          'تصميم الحاويات يبقى محفوظاً ويمكن الرجوع إليه بـ use_container_theme.',
        inputSchema: {
          storeId: z.string().uuid().describe('معرّف المتجر'),
          version: VID.describe('معرّف النسخة من submit_code_theme أو list_code_theme_versions'),
        },
      },
      ({ storeId, version }) => toToolResult(() => this.mdstore.codeThemeActivate(apiKey, storeId, version)),
    );

    server.registerTool(
      'use_container_theme',
      {
        title: 'الرجوع لنظام الحاويات',
        description: 'يوقف الثيم بالكود ويرجع المتجر لتصميم الحاويات كما تركه التاجر. النسخ بالكود تبقى محفوظة. بطلب صريح من التاجر فقط.',
        inputSchema: { storeId: z.string().uuid().describe('معرّف المتجر') },
      },
      ({ storeId }) => toToolResult(() => this.mdstore.codeThemeDeactivate(apiKey, storeId)),
    );
  }
}
