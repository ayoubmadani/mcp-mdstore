import { Injectable } from '@nestjs/common';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { MdstoreClient } from '../mdstore/mdstore.client';
import { toToolResult } from './tool-result';

const OPS = [
  'set_colors', 'set_options', 'update', 'insert', 'remove', 'move', 'duplicate',
  'apply_template', 'set_header', 'set_footer', 'add_page', 'remove_page', 'set_page',
] as const;

// «صمّم متجرك» من المحادثة: قراءة التصميم، تعديل المسودة بعمليات صغيرة، ونشر بطلب صريح.
// الـ API يتحقق من كل شيء (الهوية مقفلة، الأجزاء الثابتة محمية، الوضوح عند النشر).
@Injectable()
export class StoreDesignTool {
  constructor(private readonly mdstore: MdstoreClient) {}

  register(server: McpServer, apiKey: string) {
    server.registerTool(
      'get_design_catalog',
      {
        title: 'دليل «صمّم متجرك»',
        description:
          'القواعد + أنواع العناصر وحقول كل نوع (والقيم المسموحة) + الأقسام الجاهزة (presets) + القوالب + تصاميم الشريط والفوتر + الخيارات العامة. ' +
          'استدعه مرة قبل أول edit_store_design في المحادثة.',
        inputSchema: { storeId: z.string().uuid().describe('معرّف المتجر') },
      },
      ({ storeId }) => toToolResult(() => this.mdstore.designCatalog(apiKey, storeId)),
    );

    server.registerTool(
      'get_store_design',
      {
        title: 'تصميم المتجر الحالي',
        description:
          'شجرة تصميم المتجر (المسودة الحالية): الشريط العلوي، الهيدر، الفوتر، وكل صفحة بعناصرها (id, type, s = الإعدادات غير الافتراضية) ' +
          '+ ألوان المتجر (tokens, palette) + contrastIssues + active (هل يعرض المتجر هذا التصميم للزبائن) + editorUrl (لمعاينته في لوحة التحكم). ' +
          'استعمل المعرّفات (id) منه في edit_store_design.',
        inputSchema: { storeId: z.string().uuid().describe('معرّف المتجر') },
      },
      ({ storeId }) => toToolResult(() => this.mdstore.designOutline(apiKey, storeId)),
    );

    server.registerTool(
      'edit_store_design',
      {
        title: 'تعديل تصميم المتجر (مسودة)',
        description:
          'يطبّق عمليات على المسودة دفعة واحدة (الكل أو لا شيء). الزبائن لا يرون شيئاً حتى publish_store_design. العمليات:\n' +
          '- {op:"set_colors", primary?, secondary?, background?, text?} — #hex أو "" (= لون المتجر/الافتراضي). باقي الدرجات تُشتق.\n' +
          '- {op:"set_options", options:{key:value}} — خيارات عامة (الاستمارة، حجم النص، المسافات). الخطوط والحواف مقفلة.\n' +
          '- {op:"update", id, settings?, name?, visibility?:{mobile,desktop}} — id عنصر، أو "topbar"/"header"/"footer". الإعدادات تُدمج (null = افتراضي).\n' +
          '- {op:"insert", parent, index?, preset? | node?} — parent: "page:<slug>" أو "header" أو "footer" أو id حاوية. node = {type, settings?, name?, children?} (الأبناء للحاويات فقط).\n' +
          '- {op:"remove", id} · {op:"duplicate", id} · {op:"move", id, parent, index?}\n' +
          '- {op:"apply_template", template} — يستبدل الصفحات الأساسية والشريط والفوتر والألوان (الصفحات الإضافية تبقى). اطلب موافقة التاجر أولاً.\n' +
          '- {op:"set_header", preset} · {op:"set_footer", preset}\n' +
          '- {op:"add_page", slug, title} · {op:"remove_page", slug} · {op:"set_page", page, title?, hideHeader?, hideFooter?}\n' +
          'الألوان في الإعدادات (bg/fg/accent/borderColor): "" أو دور "@primary" "@primarySoft" "@primaryDark" "@secondary" "@background" "@surface" "@text" "@muted" "@white" "@black" أو #hex — فضّل الأدوار. ' +
          'النتيجة: warnings (قيم تُجوهلت) و created (معرّفات العناصر الجديدة) و contrastIssues (يجب إصلاحها قبل النشر).',
        inputSchema: {
          storeId: z.string().uuid().describe('معرّف المتجر'),
          ops: z.array(z.object({ op: z.enum(OPS) }).passthrough()).min(1).max(60).describe('العمليات بالترتيب'),
        },
      },
      ({ storeId, ops }) => toToolResult(() => this.mdstore.designOps(apiKey, storeId, ops)),
    );

    server.registerTool(
      'publish_store_design',
      {
        title: 'نشر تصميم المتجر',
        description:
          'ينشر المسودة الحالية فتظهر للزبائن فوراً (ويُحفظ إصدار في السجل يمكن الرجوع إليه من المحرر). ' +
          'لا تستدعه إلا إذا طلب التاجر النشر صراحة بعد أن عرضت عليه ملخص التعديلات. يُرفض إن وُجد نص غير واضح على خلفيته، ' +
          'أو إن كان ثيم المتجر الأصلي خارج خطته.',
        inputSchema: {
          storeId: z.string().uuid().describe('معرّف المتجر'),
          confirm: z.literal(true).describe('true = التاجر طلب النشر صراحة'),
        },
      },
      ({ storeId }) => toToolResult(() => this.mdstore.designPublish(apiKey, storeId)),
    );
  }
}
