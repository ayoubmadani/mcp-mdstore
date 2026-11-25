import { Injectable } from '@nestjs/common';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { MdstoreClient } from '../mdstore/mdstore.client';
import { toToolResult } from './tool-result';

// أدوات مدير المنصة للكلمات الممنوعة — لمفتاح mdsa_ فقط.
// الكلمة الممنوعة تُستبدل بـ *** في نصوص المتاجر والمنتجات وطلبات الزبائن وأسماء الحسابات
// (والنطاق الذي يحتويها يُرفض). القراءة بلا PIN، والإضافة والحذف بـ PIN جديد لكل مرة.

const PIN_FIELDS = {
  pin: z.string().regex(/^\d{6}$/).optional().describe('رمز PIN من 6 أرقام يعطيه المستخدم لهذا التحدّي'),
  challenge_token: z.string().optional().describe('التوكن الذي أرجعته الأداة في الاستدعاء الأول'),
};
const PIN_HELP =
  'يحتاج PIN جديداً: استدعِ الأداة أولاً بدون pin و challenge_token فترجع اسم التحدّي؛ اعرض التغيير على المستخدم ' +
  'واطلب الـ PIN (لا تخمّنه)، ثم أعد الاستدعاء بنفس البيانات مع pin و challenge_token.';
const words = z.array(z.string().min(2).max(120)).min(1).max(500)
  .describe('الكلمات أو العبارات، كل عنصر كلمة/عبارة (عربية، دارجة، فرنسية…). التشكيل والتطويل وأشكال الألف والحروف المكررة لا تهم، والسوابق (ال، و، ب…) تُلتقط تلقائياً — لا داعي لكتابة كل الأشكال');

@Injectable()
export class AdminBadWordsTool {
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
            instructions: `اعرض التغيير على المستخدم واطلب رمز PIN للتحدّي ${label} (6 أرقام)، ثم أعد استدعاء ${tool} بنفس البيانات مع pin و challenge_token.`,
          };
        }
        return run(pin, token);
      });

    server.registerTool(
      'admin_list_bad_words',
      {
        title: 'الكلمات الممنوعة (أدمن)',
        description: 'يعرض قائمة الكلمات الممنوعة الحالية (تُستبدل بـ *** في المتاجر والمنتجات وطلبات الزبائن وأسماء الحسابات).',
        inputSchema: {},
      },
      () => toToolResult(() => this.mdstore.adminListBadWords(apiKey)),
    );

    server.registerTool(
      'admin_add_bad_words',
      {
        title: 'إضافة كلمات ممنوعة (أدمن)',
        description: 'يضيف كلمات أو عبارات إلى قائمة الكلمات الممنوعة (المكررة تُتجاهل). تُطبَّق على ما يُحفظ من الآن (خلال دقيقة). ' + PIN_HELP,
        inputSchema: { words, ...PIN_FIELDS },
      },
      ({ words: w, pin, challenge_token }) =>
        withPin('admin_add_bad_words', { add: w }, pin, challenge_token, (p, t) => this.mdstore.adminAddBadWords(apiKey, w, p, t)),
    );

    server.registerTool(
      'admin_remove_bad_words',
      {
        title: 'حذف كلمات ممنوعة (أدمن)',
        description: 'يحذف كلمات أو عبارات من قائمة الكلمات الممنوعة (بنصها كما في القائمة). ' + PIN_HELP,
        inputSchema: { words, ...PIN_FIELDS },
      },
      ({ words: w, pin, challenge_token }) =>
        withPin('admin_remove_bad_words', { remove: w }, pin, challenge_token, (p, t) => this.mdstore.adminRemoveBadWords(apiKey, w, p, t)),
    );
  }
}
