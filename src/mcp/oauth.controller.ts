import { Body, Controller, Get, HttpCode, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { MdstoreClient } from '../mdstore/mdstore.client';

// «ربط Claude بزر» (OAuth 2.1 + PKCE + تسجيل العميل التلقائي) — Claude يضيف https://mcp.mdstore.top/mcp بلا مفتاح:
// 401 ← يقرأ صفحات الاكتشاف ← /register ← /authorize (صفحة «سماح» في لوحة التحكم) ← /token ← التوكن = مفتاح mdk_ عادي.
// الرابط القديم /mcp/<المفتاح> يبقى يعمل كما هو.

export const PUBLIC_URL = (process.env.MCP_PUBLIC_URL || 'https://mcp.mdstore.top').replace(/\/$/, '');
const APP_URL = (process.env.MDSTORE_APP_URL || 'https://app.mdstore.top').replace(/\/$/, '');

// نفس قائمة الـ API: Claude (الويب والتطبيقات) + localhost (Claude Code / Desktop)
const ALLOWED_REDIRECT = [
  /^https:\/\/claude\.ai\/api\/mcp\/auth_callback$/,
  /^https:\/\/claude\.com\/api\/mcp\/auth_callback$/,
  /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/[\w\-./]*$/,
];
const allowed = (u: unknown) => typeof u === 'string' && ALLOWED_REDIRECT.some((r) => r.test(u));

// client_id بلا قاعدة بيانات: عناوين الرجوع واسم العميل مرمّزة داخله (والتحقق الحقيقي في قائمة العناوين المسموحة + PKCE)
type Client = { r: string[]; n: string };
const encodeClient = (c: Client) => `mdc_${Buffer.from(JSON.stringify(c)).toString('base64url')}`;
function decodeClient(id: unknown): Client | null {
  try {
    if (typeof id !== 'string' || !id.startsWith('mdc_')) return null;
    const c = JSON.parse(Buffer.from(id.slice(4), 'base64url').toString('utf8'));
    return Array.isArray(c?.r) ? { r: c.r.filter(allowed), n: String(c.n || 'Claude').slice(0, 40) } : null;
  } catch { return null; }
}

export const resourceMetadata = () => ({
  resource: `${PUBLIC_URL}/mcp`,
  authorization_servers: [PUBLIC_URL],
  bearer_methods_supported: ['header'],
  resource_name: 'MD Store',
});

const serverMetadata = () => ({
  issuer: PUBLIC_URL,
  authorization_endpoint: `${PUBLIC_URL}/authorize`,
  token_endpoint: `${PUBLIC_URL}/token`,
  registration_endpoint: `${PUBLIC_URL}/register`,
  response_types_supported: ['code'],
  grant_types_supported: ['authorization_code', 'refresh_token'],
  code_challenge_methods_supported: ['S256'],
  token_endpoint_auth_methods_supported: ['none'],
});

@Controller()
export class OAuthController {
  constructor(private readonly mdstore: MdstoreClient) {}

  @Get(['.well-known/oauth-protected-resource', '.well-known/oauth-protected-resource/mcp'])
  resource() {
    return resourceMetadata();
  }

  @Get(['.well-known/oauth-authorization-server', '.well-known/oauth-authorization-server/mcp', '.well-known/openid-configuration'])
  server() {
    return serverMetadata();
  }

  @Post('register')
  @HttpCode(201)
  register(@Body() body: { redirect_uris?: unknown; client_name?: unknown }, @Res({ passthrough: true }) res: Response) {
    const uris = Array.isArray(body?.redirect_uris) ? body.redirect_uris.filter(allowed) : [];
    if (!uris.length) {
      res.status(400);
      return { error: 'invalid_redirect_uri', error_description: 'redirect_uri not allowed' };
    }
    const name = typeof body.client_name === 'string' && body.client_name.trim() ? body.client_name.trim().slice(0, 40) : 'Claude';
    return {
      client_id: encodeClient({ r: uris, n: name }),
      client_id_issued_at: Math.floor(Date.now() / 1000),
      client_name: name,
      redirect_uris: uris,
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    };
  }

  // يحوّل التاجر إلى لوحة التحكم (تسجيل الدخول + «سماح») — الموافقة نفسها في الـ API
  @Get('authorize')
  authorize(@Query() q: Record<string, string>, @Res() res: Response) {
    const client = decodeClient(q.client_id);
    const redirect = q.redirect_uri || client?.r[0];
    if (!client || !redirect || !client.r.includes(redirect)) {
      return res.status(400).type('text/plain; charset=utf-8').send('طلب ربط غير صالح (client_id أو redirect_uri).');
    }
    const back = (error: string) => {
      const u = new URL(redirect);
      u.searchParams.set('error', error);
      if (q.state) u.searchParams.set('state', q.state);
      return res.redirect(u.toString());
    };
    if (q.response_type !== 'code') return back('unsupported_response_type');
    if (!q.code_challenge || (q.code_challenge_method && q.code_challenge_method !== 'S256')) return back('invalid_request');
    const u = new URL(`${APP_URL}/connect/claude`);
    for (const k of ['client_id', 'state', 'code_challenge', 'code_challenge_method']) if (q[k]) u.searchParams.set(k, q[k]);
    u.searchParams.set('redirect_uri', redirect);
    u.searchParams.set('client_name', client.n);
    return res.redirect(u.toString());
  }

  @Post('token')
  async token(@Body() body: Record<string, unknown>, @Res() res: Response) {
    const { status, data } = await this.mdstore.oauthToken(body ?? {});
    res.status(status).set('Cache-Control', 'no-store').json(data);
  }
}
