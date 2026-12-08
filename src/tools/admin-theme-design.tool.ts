import { Injectable } from '@nestjs/common';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { MdstoreClient } from '../mdstore/mdstore.client';
import { toToolResult } from './tool-result';

const SLUG = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).describe('slug الثيم (أنشئه أولاً بـ admin_create_theme)');

// ثيم من الصفر (أدمن): ملف تصميم يعمل بمحرّك «صمّم متجرك» — بلا كود TSX.
@Injectable()
export class AdminThemeDesignTool {
  constructor(private readonly mdstore: MdstoreClient) {}

  register(server: McpServer, apiKey: string) {
    server.registerTool(
      'admin_theme_design_catalog',
      {
        title: 'دليل صنع ثيم (أدمن)',
        description:
          'القواعد + أنواع الحاويات والعناصر وحقولها وقيمها + الأقسام الجاهزة + القوالب + تصاميم الشريط والفوتر + الخيارات + identity (الخطوط والحواف — مفتوحة للأدمن). ' +
          'استدعه قبل أول admin_edit_theme_design.',
        inputSchema: {},
      },
      () => toToolResult(() => this.mdstore.adminThemeDesign(apiKey, 'GET', 'catalog')),
    );

    server.registerTool(
      'admin_get_theme_design',
      {
        title: 'تصميم ثيم (أدمن)',
        description: 'مسودة تصميم الثيم مختصرة: الهوية والألوان، الشريط، الفوتر، وكل صفحة بحاوياتها وعناصرها (id, type, s) + contrastIssues + published.',
        inputSchema: { slug: SLUG },
      },
      ({ slug }) => toToolResult(() => this.mdstore.adminThemeDesign(apiKey, 'GET', slug)),
    );

    server.registerTool(
      'admin_edit_theme_design',
      {
        title: 'بناء/تعديل تصميم ثيم (أدمن)',
        description:
          'يبني الثيم بعمليات على مسودته (الكل أو لا شيء، حتى 60 عملية في الطلب — قسّم البناء الكبير على عدة طلبات). ' +
          'أول مرة: {op:"start", from:"blank"} (الصفحات الأساسية بأجزائها الثابتة) أو from: اسم قالب. ' +
          'ثم نفس عمليات edit_store_design: set_colors, set_options (ومعها الهوية: font, headingFont, headingWeight, radius, btnRadius, surface, line, formBg, formText, fieldBg), ' +
          'update, insert (preset أو node {type, settings, name, children}), remove, move, duplicate, apply_template, set_header, set_footer, add_page, remove_page, set_page. ' +
          'ابنِ كل صفحات المتجر (home, product, cart, success, bundle, contact, privacy, terms, cookies, confirm): أقسام قبل/بعد الجزء الثابت لكل صفحة. ' +
          'في حاوية direction:"row" كل ابن حاوية (جزء) بعرض w. الألوان بالأدوار (@primary …) ليتبع الثيم ألوان كل متجر. ' +
          'النصوص بالعربية، ولبيانات المتجر: {{hero.title}} {{hero.subtitle}} {{hero.image}} {{store.name}} {{store.about}}. ' +
          'التجار لا يرون شيئاً حتى admin_publish_theme_design.',
        inputSchema: {
          slug: SLUG,
          ops: z.array(z.object({ op: z.string() }).passthrough()).min(1).max(61).describe('العمليات بالترتيب'),
        },
      },
      ({ slug, ops }) => toToolResult(() => this.mdstore.adminThemeDesign(apiKey, 'POST', `${slug}/ops`, { ops })),
    );

    server.registerTool(
      'admin_preview_theme_design',
      {
        title: 'معاينة ثيم على متجر تجريبي (أدمن)',
        description:
          'يضع مسودة الثيم على متجر تجريبي (من admin_list_demo_stores) لرؤيته حقيقياً على رابطه — يرفض المتاجر الحقيقية. ' +
          'أعد الاستدعاء بعد كل تعديل لتحديث المعاينة.',
        inputSchema: { slug: SLUG, storeId: z.string().uuid().describe('معرّف متجر تجريبي') },
      },
      ({ slug, storeId }) => toToolResult(() => this.mdstore.adminThemeDesign(apiKey, 'POST', `${slug}/preview/${storeId}`, {})),
    );

    server.registerTool(
      'admin_publish_theme_design',
      {
        title: 'نشر ثيم التصميم (أدمن)',
        description:
          'ينشر مسودة الثيم: التجار الذين يختارونه بعد الآن يأخذون نسخة منه جاهزة للتعديل (المتاجر التي أخذت نسخة سابقاً لا تتغير). ' +
          'يُرفض إن وُجد نص غير واضح. الثيم يبقى غير مفعّل/في التجربة حتى admin_update_theme. ' +
          'خطوات: admin_request_pin ← اطلب الـ PIN من المستخدم ← هذه الأداة.',
        inputSchema: {
          slug: SLUG,
          pin: z.string().regex(/^\d{6}$/).describe('رمز PIN من 6 أرقام يعطيه المستخدم'),
          challenge_token: z.string().describe('من admin_request_pin'),
        },
      },
      ({ slug, pin, challenge_token }) =>
        toToolResult(() => this.mdstore.adminThemeDesign(apiKey, 'POST', `${slug}/publish`, { pin, challenge_token })),
    );
  }
}
