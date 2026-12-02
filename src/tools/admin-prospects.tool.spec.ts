import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { AdminProspectsTool } from './admin-prospects.tool';

const ID = '1b4e28ba-2fa1-41d2-883f-0016d3cca427';

async function connect() {
  const calls: any[] = [];
  const fake: any = {
    adminPinChallenge: async () => ({ label: 'ZZMMHH', challenge_token: 'tok-1' }),
    adminListProspects: async (_k: string, f: any) => { calls.push(['list', f]); return { items: [], counts: {} }; },
    adminAddProspects: async (...a: any[]) => { calls.push(['add', ...a.slice(1)]); return { added: a[1].length }; },
    adminUpdateProspect: async (...a: any[]) => { calls.push(['update', ...a.slice(1)]); return { ok: true }; },
  };
  const server = new McpServer({ name: 't', version: '0' });
  new AdminProspectsTool(fake).register(server, 'mdsa_test');
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'c', version: '0' });
  await Promise.all([server.connect(a), client.connect(b)]);
  const call = async (name: string, args: any) => { const r: any = await client.callTool({ name, arguments: args }); const t = r.content[0].text; try { return JSON.parse(t); } catch { throw new Error(t); } };
  return { client, call, calls };
}

const lead = { name: 'PARAPHARM EL BIAR', city: 'الأبيار', rating: 4, contact: 'رسالة عبر وادكنيس', message: 'سلام m.mdstore.top', url: 'https://www.ouedkniss.com/store/13543/parapharm-el-biar/' };

describe('AdminProspectsTool', () => {
  it('registers the three tools', async () => {
    const { client } = await connect();
    expect((await client.listTools()).tools.map((t) => t.name).sort()).toEqual(['admin_add_prospects', 'admin_list_prospects', 'admin_update_prospect']);
  });

  it('listing needs no PIN and passes filters', async () => {
    const { call, calls } = await connect();
    await call('admin_list_prospects', { status: 'new', city: 'سطيف' });
    expect(calls).toEqual([['list', { status: 'new', city: 'سطيف' }]]);
  });

  it('adding asks for a PIN first, then saves', async () => {
    const { call, calls } = await connect();
    const r = await call('admin_add_prospects', { items: [lead] });
    expect(r).toMatchObject({ status: 'pin_required', challenge: 'ZZMMHH', change: { count: 1, names: ['PARAPHARM EL BIAR'] } });
    expect(calls).toHaveLength(0);
    await call('admin_add_prospects', { items: [lead], pin: '123456', challenge_token: 'tok-1' });
    expect(calls).toEqual([['add', [lead], '123456', 'tok-1']]);
  });

  it('update forwards only the changes; bad status rejected', async () => {
    const { call, calls } = await connect();
    await call('admin_update_prospect', { id: ID, status: 'sent', pin: '123456', challenge_token: 'tok-1' });
    expect(calls).toEqual([['update', ID, { status: 'sent' }, '123456', 'tok-1']]);
    await expect(call('admin_update_prospect', { id: ID, status: 'bogus' })).rejects.toThrow(/Invalid/);
  });
});
