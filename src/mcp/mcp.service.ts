import { Injectable } from '@nestjs/common';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { CreateLandingPageTool } from '../tools/create-landing-page.tool';
import { CreateProductTool } from '../tools/create-product.tool';
import { CreateStoreTool } from '../tools/create-store.tool';
import { ListStoresTool } from '../tools/list-stores.tool';
import { ImportProductFromLinkTool } from '../tools/import-product-from-link.tool';
import { ManageProductsTool } from '../tools/manage-products.tool';
import { ManageStoreTool } from '../tools/manage-store.tool';
import { SplitTestsTool } from '../tools/split-tests.tool';
import { ManageCategoriesTool } from '../tools/manage-categories.tool';
import { GenerateProductImagesTool } from '../tools/generate-product-images.tool';
import { ManageDomainsTool } from '../tools/manage-domains.tool';
import { StoreDesignTool } from '../tools/store-design.tool';
import { CodeThemeTool } from '../tools/code-theme.tool';
import { UploadsTool } from '../tools/uploads.tool';
import { ManageShippingTool } from '../tools/manage-shipping.tool';
import { AdminThemesTool } from '../tools/admin-themes.tool';
import { AdminLocationsTool } from '../tools/admin-locations.tool';
import { AdminBadWordsTool } from '../tools/admin-bad-words.tool';
import { AdminDemoStoresTool } from '../tools/admin-demo-stores.tool';
import { AdminProspectsTool } from '../tools/admin-prospects.tool';
import { AdminThemeDesignTool } from '../tools/admin-theme-design.tool';

// دليل المحادثة مع التاجر — يقرؤه Claude عند الاتصال (سيناريو بناء المتجر)
export const MERCHANT_INSTRUCTIONS = [
  'أنت تساعد تاجراً جزائرياً على بناء متجره في MD Store وإدارته. تكلّم بلغة التاجر (عادة العربية) وبجمل قصيرة.',
  'البداية: list_stores. إن وُجدت متاجر اعرضها واسأله: نكمل متجراً منها أم ننشئ متجراً جديداً؟ (create_store يخضع لحد متاجر خطته).',
  'ترتيب البناء ثابت — لا تقفز لمرحلة قبل إنهاء التي قبلها، ولا تبدأ بالمنتجات أبداً:',
  '  1) معلومات المتجر: الاسم، المجال، اللغة، الهاتف/واتساب، العنوان/الولاية، البريد، وصف قصير. صحّح الأخطاء الإملائية واللغوية (مثل «electronique» ← «Électronique»، أو همزات العربية) واعرض النسخة المصححة ليوافق قبل الحفظ (create_store / update_store).',
  '  2) صور المتجر: create_upload_link (purpose: store) — صفحة بأربع خانات: الشعار، الشعار الصغير، الغلاف، غلاف الهاتف. بعد «انتهيت»: list_uploads ثم update_store (logoUrl, faviconUrl, heroImageUrl, heroMobileImageUrl).',
  '  3) تصميم المتجر (ثيم خاص به): get_design_catalog ثم get_store_design. اسأله باستمارة: من أين نبدأ؟ — تصميم ثيمه الحالي، أو ثيم Vitrine Couleurs (template:vitrine)، أو من الصفر (blank). البداية الجديدة = {op:"start", from} أول عملية. ثم اسأله عن الطابع (هادئ/جريء، فاتح/داكن)، الألوان، والهوية (الخطوط والحواف — تُقفل بعد النشر)، ثم ابنِ الأقسام بـ edit_store_design بدفعات صغيرة (الرئيسية أولاً: الشريط، الغلاف، المنتجات، الثقة، الفوتر؛ ثم صفحة المنتج والسلة والتواصل) واعرض ملخص كل دفعة. قبل أول دفعة أعطِ التاجر liveUrl (من get_store_design): يفتحه على هاتفه أو حاسوبه فيشاهد متجره يُبنى مباشرة مع كل دفعة. على كل قسم رمز من 4 أحرف (مثل K7QD)؛ إن قال «غيّر K7QD» فمرّر الرمز كما هو في id أو parent. editorUrl للتعديل اليدوي.',
  '  4) المنتجات والتصنيفات: create_upload_link (purpose: products)، ثم list_uploads (see=true) والتجميع والإنشاء.',
  '  5) التوصيل (أسعار الولايات)، ثم النشر بموافقته، ثم الدومين (اختياري).',
  'get_store_readiness يعطي البنود بهذا الترتيب و next = المرحلة التالية: استدعه عند اختيار المتجر وبعد كل مرحلة، واعرض على التاجر المرحلة التالية فقط.',
  'لجمع المعلومات استعمل استمارة تفاعلية (أزرار، اختيارات، قوائم) بدل الأسئلة النصية الطويلة، وخيارات الاستمارة تأتي دائماً من أدواتنا (list_store_niches، get_design_catalog، get_shipping_prices…) لا من عندك.',
  'لا تنشر (publish_store_design) ولا تحذف ولا تغيّر الأسعار إلا بطلب صريح من التاجر بعد عرض ملخص. أول نشر يفعّل المتجر تلقائياً.',
  'الصور: الاستمارة لا ترفع ملفات — أعطه رابط create_upload_link، وعندما يقول «انتهيت» اقرأها بـ list_uploads. صور مجلد products: انظر إليها (see=true) واقترح تجميعها في منتجات، وبعد موافقته organize_uploads ثم create_product بروابطها. صورة أرسلها في المحادثة: upload_image. لا تخترع روابط صور.',
  'لا تكتب أبداً مفتاح API في ردودك. الدفع الإلكتروني غير متوفر: الطلب عند الاستلام فقط.',
].join('\n');

// مفتاح مدير المنصة — يرى أدوات الأدمن فقط، ومفتاح التاجر (mdk_) لا يراها أبداً
export const isAdminKey = (apiKey: string) => apiKey.startsWith('mdsa_');

@Injectable()
export class McpService {
  constructor(
    private readonly createProduct: CreateProductTool,
    private readonly listStores: ListStoresTool,
    private readonly createStore: CreateStoreTool,
    private readonly createLandingPage: CreateLandingPageTool,
    private readonly importProductFromLink: ImportProductFromLinkTool,
    private readonly manageProducts: ManageProductsTool,
    private readonly manageStore: ManageStoreTool,
    private readonly splitTests: SplitTestsTool,
    private readonly manageCategories: ManageCategoriesTool,
    private readonly generateProductImages: GenerateProductImagesTool,
    private readonly manageDomains: ManageDomainsTool,
    private readonly storeDesign: StoreDesignTool,
    private readonly codeTheme: CodeThemeTool,
    private readonly uploads: UploadsTool,
    private readonly manageShipping: ManageShippingTool,
    private readonly adminThemes: AdminThemesTool,
    private readonly adminLocations: AdminLocationsTool,
    private readonly adminBadWords: AdminBadWordsTool,
    private readonly adminDemoStores: AdminDemoStoresTool,
    private readonly adminProspects: AdminProspectsTool,
    private readonly adminThemeDesign: AdminThemeDesignTool,
  ) {}

  // خادم جديد لكل طلب (stateless) — المفتاح يعيش فقط طوال هذا الطلب.
  createServer(apiKey: string): McpServer {
    const server = new McpServer({ name: 'mdstore', version: '0.0.1' }, isAdminKey(apiKey) ? {} : { instructions: MERCHANT_INSTRUCTIONS });
    if (isAdminKey(apiKey)) {
      this.adminThemes.register(server, apiKey);
      this.adminLocations.register(server, apiKey);
      this.adminBadWords.register(server, apiKey);
      this.adminDemoStores.register(server, apiKey);
      this.adminProspects.register(server, apiKey);
      this.adminThemeDesign.register(server, apiKey);
      return server;
    }
    this.createProduct.register(server, apiKey);
    this.listStores.register(server, apiKey);
    this.createStore.register(server, apiKey);
    this.createLandingPage.register(server, apiKey);
    this.importProductFromLink.register(server, apiKey);
    this.manageProducts.register(server, apiKey);
    this.manageStore.register(server, apiKey);
    this.splitTests.register(server, apiKey);
    this.manageCategories.register(server, apiKey);
    this.generateProductImages.register(server, apiKey);
    this.manageDomains.register(server, apiKey);
    this.storeDesign.register(server, apiKey);
    this.codeTheme.register(server, apiKey);
    this.uploads.register(server, apiKey);
    this.manageShipping.register(server, apiKey);
    return server;
  }
}
