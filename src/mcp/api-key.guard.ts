import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import { PUBLIC_URL } from './oauth.controller';

export type RequestWithApiKey = Request & { mdstoreApiKey: string };

// يقرأ مفتاح MdStore من ترويسة Authorization: Bearer، أو api-key / x-api-key، أو من الرابط (/mcp/<المفتاح>)
// لأن موصلات claude.ai المخصصة لا تسمح بترويسات — فقط رابط (أو OAuth).
// لا يتحقق من صلاحيته — md-store-api هي من تقرر ذلك.
@Injectable()
export class ApiKeyGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<RequestWithApiKey>();
    // نقبل المفتاح من أي مصدر وبأي صيغة: «Bearer mdk_…» أو «mdk_…» وحده،
    // في authorization أو api-key أو x-api-key، أو في الرابط /mcp/<المفتاح>
    const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';
    const candidates = [
      first(req.headers.authorization),
      first(req.headers['api-key']),
      first(req.headers['x-api-key']),
      (req.params as Record<string, string> | undefined)?.key ?? '',
    ];
    const cleaned = candidates.map((v) => v.trim().replace(/^Bearer\s+/i, '').trim());
    // مفتاح MdStore يبدأ بـ mdk_ — نفضّله على أي قيمة أخرى (claude.ai قد يرسل
    // ترويسة Authorization خاصة به إلى جانب ترويسة api-key)
    // ومفتاح مدير المنصة يبدأ بـ mdsa_
    const key = cleaned.find((v) => v.startsWith('mdk_') || v.startsWith('mdsa_')) ?? cleaned.find((v) => v.length > 0);

    if (!key) {
      // ربط بزر: Claude يقرأ هذه الترويسة فيبدأ OAuth
      context.switchToHttp().getResponse().set('WWW-Authenticate', `Bearer resource_metadata="${PUBLIC_URL}/.well-known/oauth-protected-resource"`);
      throw new UnauthorizedException(
        'مفتاح API مفقود. استعمل الرابط https://<الخادم>/mcp/<المفتاح> أو الترويسة Authorization: Bearer <المفتاح> — ولّد المفتاح من لوحة تحكم MdStore.',
      );
    }

    req.mdstoreApiKey = key;
    return true;
  }
}
