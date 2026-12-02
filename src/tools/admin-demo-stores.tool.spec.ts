import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { AdminDemoStoresTool } from './admin-demo-stores.tool';

const SID = '66727858-c872-4b57-bc28-cb7ba0d3a327';
const PID = '1b4e28ba-2fa1-41d2-883f-0016d3cca427';

async function connect() {
  const calls: any[] = [];
  const fake: any = {
    adminPinChallenge: async () => ({ label: 'ZZMMHH', challenge_token: 'tok-1' }),
    adminListDemoStores: async () => [{ id: SID }],
    adminGetDemoStore: async (_k: string, id: string) => ({ id }),
    adminDemoStoreWrite: async (...a: any[]) => { calls.push(a); return { ok: true }; },
    adminCreateDemoStore: async (...a: any[]) => { calls.push(['create', ...a.slice(1)]); return { id: 'new' }; },
  };
  const server = new McpServer({ name: 't', version: '0' });
  new AdminDemoStoresTool(fake).register(server, 'mdsa_test');
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'c', version: '0' });
  await Promise.all([server.connect(a), client.connect(b)]);
  const call = async (name: string, args: any) => { const t = ((await client.callTool({ name, arguments: args })) as any).content[0].text; try { return JSON.parse(t); } catch { throw new Error(t); } };
  return { client, call, calls };
}

describe('AdminDemoStoresTool', () => {
  it('registers the demo-store tools', async () => {
    const { client } = await connect();
    const names = (await client.listTools()).tools.map((t) => t.name).sort();
    expect(names).toEqual(['admin_copy_demo_images', 'admin_create_demo_store', 'admin_extend_demo_store', 'admin_get_demo_product', 'admin_get_demo_store', 'admin_list_demo_stores',
      'admin_list_demo_themes', 'admin_remove_demo_category', 'admin_remove_demo_product', 'admin_save_demo_category', 'admin_save_demo_product',
      'admin_set_demo_email', 'admin_update_demo_store']);
  });

  it('reads need no PIN', async () => {
    const { call, calls } = await connect();
    expect(await call('admin_get_demo_store', { storeId: SID })).toEqual({ id: SID });
    expect(calls).toHaveLength(0);
  });

  it('a write without a PIN only returns the challenge — nothing is sent', async () => {
    const { call, calls } = await connect();
    const r = await call('admin_update_demo_store', { storeId: SID, isActive: true, design: { primaryColor: '#112233' } });
    expect(r).toMatchObject({ status: 'pin_required', challenge: 'ZZMMHH', challenge_token: 'tok-1', change: { storeId: SID, isActive: true } });
    expect(calls).toHaveLength(0);
  });

  it('with a PIN the write reaches the API with the right action', async () => {
    const { call, calls } = await connect();
    await call('admin_update_demo_store', { storeId: SID, hero: { title: 'H' }, pin: '123456', challenge_token: 'tok-1' });
    await call('admin_save_demo_product', { storeId: SID, productId: PID, price: 4500, isActive: true, pin: '123456', challenge_token: 'tok-1' });
    await call('admin_remove_demo_product', { storeId: SID, productId: PID, pin: '123456', challenge_token: 'tok-1' });
    await call('admin_extend_demo_store', { storeId: SID, days: 10, pin: '123456', challenge_token: 'tok-1' });
    expect(calls.map((c) => [c[1], c[2], c[3], c[4], c[5]])).toEqual([
      [SID, 'update', { hero: { title: 'H' } }, '123456', 'tok-1'],
      [SID, 'products', { productId: PID, price: 4500, isActive: true }, '123456', 'tok-1'],
      [SID, `products/${PID}/remove`, { productId: PID }, '123456', 'tok-1'],
      [SID, 'extend', { days: 10 }, '123456', 'tok-1'],
    ]);
  });

  it('create: preview without PIN, then sends store + products', async () => {
    const { call, calls } = await connect();
    const body = { store: { name: 'Umé', logo: 'https://cdn.example.com/logo.png', cover: 'https://cdn.example.com/cover.jpg' }, products: [{ title: 'زيت الأرغان', price: 1800, images: ['https://cdn.example.com/a.jpg'] }], prospectId: PID };
    expect(await call('admin_create_demo_store', body)).toMatchObject({ status: 'pin_required', change: { store: 'Umé', products: 1, prospectId: PID } });
    expect(calls).toHaveLength(0);
    await call('admin_create_demo_store', { ...body, pin: '123456', challenge_token: 'tok-1' });
    expect(calls).toEqual([['create', body, '123456', 'tok-1']]);
  });
});
