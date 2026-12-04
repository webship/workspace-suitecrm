import test from 'node:test';
import assert from 'node:assert';
import fs from 'fs';

import { suitecrmTracker, itemOf, stateClassOf, statusName, STATUSES, ITEM_RE } from '../src/lib/tracker';

const CLIENT = 'b7c1d2e3-0000-4000-8000-000000000001';
const SECRET = 'f0e1d2c3b4a5968778695a4b3c2d1e0f';
const TOKEN = 'eyJ0eXAiOiJKV1QiLCJhbGciOiJSUzI1NiJ9.test';
const BASE = 'https://crm.ddev.site';
const ACCOUNT = { id: 'Webship Customer', name: 'Webship Customer', web: BASE };

const res = (type: string, id: string, attributes: Record<string, unknown>) => ({ type, id, attributes });

/** The site, as its V8 API answers: the token route, the module routes, and the requests it was sent. */
function site() {
  const sent: { method: string; route: string; body: any; headers: string; args: string[] }[] = [];
  const cases: Record<string, any> = {
    '2': res('Case', 'c2', { name: 'Exported reports have no date', case_number: '2', status: 'Open_New', state: 'Open', assigned_user_name: '', assigned_user_id: '', account_name: 'Webship Customer', account_id: 'a1', description: 'The CSV export has no date column.', created_by: 'u-owner', created_by_name: 'Owner Test', contact_created_by_id: '', date_modified: '2026-12-04T10:00:00+00:00' }),
    '6': res('Case', 'c6', { name: 'A case of another account', case_number: '6', status: 'Open_Assigned', state: 'Open', assigned_user_name: 'Sales Test', account_name: 'Other', account_id: 'a2', created_by: 'u-owner', created_by_name: 'Owner Test' }),
    '9': res('Case', 'c9', { name: 'Made by the administrator', case_number: '9', status: 'Open_New', state: 'Open', account_name: 'Webship Customer', account_id: 'a1', created_by: '1', created_by_name: 'Administrator', contact_created_by_id: '' }),
    '7': res('Case', 'c7', { name: 'Made through the portal', case_number: '7', status: 'Open_New', state: 'Open', account_name: 'Webship Customer', account_id: 'a1', created_by: '', created_by_name: '', contact_created_by_id: 'k1' }),
  };
  const users = [
    res('User', 'u-owner', { user_name: 'owner', first_name: 'Owner', last_name: 'Test', full_name: 'Owner Test', is_admin: '1' }),
    res('User', 'u-dev', { user_name: 'developer', first_name: 'Developer', last_name: 'Test', full_name: 'Developer Test', is_admin: '0' }),
    res('User', 'u-viewer', { user_name: 'viewer', first_name: 'Viewer', last_name: 'Test', full_name: 'Viewer Test', is_admin: '0' }),
  ];
  const answer = (method: string, route: string, body: any): [number, any] => {
    const [p, q = ''] = route.split('?');
    const params = new URLSearchParams(q);
    if (p === 'module/Users') {
      const by = params.get('filter[user_name][eq]');
      const first = params.get('filter[first_name][eq]');
      const last = params.get('filter[last_name][eq]');
      return [200, { data: users.filter((u) => (by ? u.attributes.user_name === by : u.attributes.first_name === first && u.attributes.last_name === last)) }];
    }
    if (p === 'module/Accounts') {
      const all = [res('Account', 'a1', { name: 'Webship Customer' }), res('Account', 'a2', { name: 'Other' })];
      const name = params.get('filter[name][eq]');
      return [200, { data: name ? all.filter((a) => a.attributes.name === name) : all }];
    }
    if (p === 'module/Cases' && method === 'GET') {
      const n = params.get('filter[case_number][eq]');
      if (n) return [200, { data: cases[n] ? [cases[n]] : [] }];
      // The assignees of the account's cases, which carry a user a person who is no administrator cannot list.
      if (params.get('fields[Cases]') === 'assigned_user_id,assigned_user_name') return [200, { data: [res('Case', 'c8', { assigned_user_id: 'u-sales', assigned_user_name: 'Sales Test' })] }];
      return [200, { data: [cases['2']] }];
    }
    if (p === 'module' && method === 'POST') return [201, { data: res('Case', 'c20', { name: body.data.attributes.name }) }];
    if (p === 'module/Cases/c20' && method === 'GET') return [200, { data: res('Case', 'c20', { case_number: '20' }) }];
    if (p === 'module' && method === 'PATCH') return [201, { data: res('Case', body.data.id, body.data.attributes) }];
    return [404, { errors: { status: 404, detail: 'not here' } }];
  };
  const lib = {
    ROOT: '/workspace',
    cliError: (s: string) => s,
    run: async (cmd: string, args: string[]) => {
      assert.strictEqual(cmd, 'curl');
      assert.ok(args.includes('-g'), 'curl does not glob the brackets of the query');
      const method = args[args.indexOf('-X') + 1];
      const hfile = args[args.indexOf('-H') + 1].slice(1);
      const headers = fs.readFileSync(hfile, 'utf8');
      assert.strictEqual(fs.statSync(hfile).mode & 0o777, 0o600, 'the headers file only for its owner');
      const bodyAt = args.indexOf('--data-binary');
      const raw = bodyAt >= 0 ? fs.readFileSync(args[bodyAt + 1].slice(1), 'utf8') : undefined;
      if (bodyAt >= 0) assert.strictEqual(fs.statSync(args[bodyAt + 1].slice(1)).mode & 0o777, 0o600, 'the body file only for its owner');
      const url = args[args.length - 1];
      if (url === `${BASE}/legacy/Api/access_token`) {
        const form = new URLSearchParams(raw || '');
        sent.push({ method, route: 'access_token', body: Object.fromEntries(form), headers, args });
        if (form.get('grant_type') !== 'client_credentials' || form.get('client_id') !== CLIENT || form.get('client_secret') !== SECRET) {
          return { ok: true, code: 0, stdout: '{"error":"invalid_client"}\n401', stderr: '' };
        }
        return { ok: true, code: 0, stdout: `${JSON.stringify({ token_type: 'Bearer', expires_in: 3600, access_token: TOKEN })}\n200`, stderr: '' };
      }
      assert.ok(url.startsWith(`${BASE}/legacy/Api/V8/`), url);
      const route = url.slice(`${BASE}/legacy/Api/V8/`.length);
      const body = raw ? JSON.parse(raw) : undefined;
      sent.push({ method, route, body, headers, args });
      if (!headers.includes(`Authorization: Bearer ${TOKEN}`)) return { ok: true, code: 0, stdout: '{}\n401', stderr: '' };
      assert.match(headers, /^Accept: application\/vnd\.api\+json$/m, 'JSON:API');
      const [status, data] = answer(method, route, body);
      return { ok: true, code: 0, stdout: `${JSON.stringify(data)}\n${status}`, stderr: '' };
    },
  };
  return { sent, lib };
}

function provider(over: Record<string, string> = {}) {
  const s = site();
  const settings = { site: 'dev/crm', url: BASE, username: 'developer', client_id: CLIENT, client_secret: SECRET, ...over };
  const api: any = { name: 'suitecrm', lib: s.lib, settings: { read: () => settings, file: 'core/config/plugin.suitecrm.settings.yml' } };
  return { p: suitecrmTracker(api), sent: s.sent };
}
const last = (sent: any[]) => sent[sent.length - 1];
const query = (r: { route: string }) => new URLSearchParams(r.route.split('?')[1] || '');

test('a case\'s status reads open, doing or done by SuiteCRM\'s values; its number is its id; its page is its record', () => {
  assert.deepStrictEqual(Object.values(STATUSES).map(([v]) => stateClassOf(v)), ['open', 'open', 'doing', 'done', 'done', 'done']);
  assert.deepStrictEqual(Object.values(STATUSES).map(([v]) => statusName(v)), Object.keys(STATUSES));
  assert.deepStrictEqual(Object.values(STATUSES).map(([, s]) => s), ['Open', 'Open', 'Open', 'Closed', 'Closed', 'Closed'], 'each status with its state');
  assert.ok(ITEM_RE.test('#12') && ITEM_RE.test('12') && !ITEM_RE.test('c12') && !ITEM_RE.test('0'));
  const i = itemOf(res('Case', 'c2', { case_number: '2', name: 'X', status: 'Open_Pending Input', assigned_user_name: 'Developer Test', account_name: 'Webship Customer' }), BASE);
  assert.deepStrictEqual([i.id, i.url, i.state, i.stateClass, i.assignees, i.column], ['2', `${BASE}/#/cases/record/c2`, 'Pending Input', 'doing', ['Developer Test'], 'Webship Customer']);
});

test('ready says what is missing; the secret is what the base checks a post for', () => {
  assert.match(provider({ url: 'CHANGE_ME' }).p.ready(), /no site address/);
  assert.match(provider({ client_secret: 'CHANGE_ME' }).p.ready(), /no OAuth2 client/);
  const { p } = provider();
  assert.strictEqual(p.ready(), '');
  assert.strictEqual(p.secret!(), SECRET);
  assert.strictEqual(p.label, 'SUITECRM');
  assert.deepStrictEqual(p.noun, { one: 'case', many: 'cases' });
  assert.strictEqual(p.capabilities.worklog, false);
  assert.deepStrictEqual(p.parseScope!('Webship Customer'), ACCOUNT, 'a scope is an account, by its name');
});

test('one token (client credentials) for many requests; the secret never on curl\'s command line nor in a header', async () => {
  const { p, sent } = provider({ site: '' });
  assert.strictEqual(await p.account(), 'Developer Test');
  assert.deepStrictEqual((await p.scopes()).map((s) => s.id), ['Webship Customer', 'Other']);
  assert.strictEqual(sent.filter((r) => r.route === 'access_token').length, 1, 'the token is kept for its lifetime');
  assert.deepStrictEqual(sent[0].body, { grant_type: 'client_credentials', client_id: CLIENT, client_secret: SECRET });
  for (const r of sent) {
    assert.ok(!r.args.join(' ').includes(SECRET), 'the secret is not on the command line');
    assert.ok(!r.headers.includes(SECRET), 'nor in a header');
    assert.ok(!r.args.join(' ').includes(TOKEN), 'nor the token');
  }
  const wrong = provider({ client_secret: 'not-the-secret' });
  assert.strictEqual(await wrong.p.account(), '', 'a wrong secret is refused by the site');
  await assert.rejects(wrong.p.list(ACCOUNT, { view: 'open', limit: 5 } as any), /refused the OAuth2 client \(401\)/);
});

test('the lists: the account\'s open cases, mine (the person\'s), someone\'s, a search, a number', async () => {
  const { p, sent } = provider();
  const open = await p.list(ACCOUNT, { view: 'open', limit: 20 } as any);
  assert.deepStrictEqual(open.map((i) => i.id), ['2']);
  let q = query(last(sent));
  assert.deepStrictEqual([q.get('filter[account_id][eq]'), q.get('filter[state][eq]'), q.get('sort'), q.get('page[size]')], ['a1', 'Open', '-case_number', '20']);
  await p.list(ACCOUNT, { view: 'mine', limit: 20 } as any);
  assert.strictEqual(query(last(sent)).get('filter[assigned_user_id][eq]'), 'u-dev', 'mine is the person\'s');
  await p.list(ACCOUNT, { view: 'assigned', who: 'Viewer Test', limit: 20 } as any);
  assert.strictEqual(query(last(sent)).get('filter[assigned_user_id][eq]'), 'u-viewer', 'by full name');
  await p.list(ACCOUNT, { view: 'query', text: 'export', limit: 20 } as any);
  q = query(last(sent));
  assert.deepStrictEqual([q.get('filter[name][like]'), q.get('filter[state][eq]')], ['%export%', null], 'a search reads the closed cases too');
  await p.list(ACCOUNT, { view: 'query', text: '#2', limit: 20 } as any);
  assert.strictEqual(query(last(sent)).get('filter[case_number][eq]'), '2', 'a number');
  await assert.rejects(p.list({ id: 'Nobody Inc', name: 'Nobody Inc', web: BASE }, { view: 'open', limit: 5 } as any), /Nobody Inc is not an account this person may see/);
});

test('one case: its description, its author with its standing, and a pointer to its updates on the site', async () => {
  const { p } = provider();
  const c = await p.get(ACCOUNT, '#2');
  assert.strictEqual(c.title, 'Exported reports have no date');
  assert.match(c.body, /^The CSV export has no date column\./);
  assert.match(c.body, /SuiteCRM's API gives no case updates: read the case's thread on the site, https:\/\/crm\.ddev\.site\/#\/cases\/record\/c2/);
  assert.deepStrictEqual(c.author, { name: 'Owner Test', association: 'owner' });
  assert.deepStrictEqual(c.comments, []);
  assert.strictEqual((await p.get(ACCOUNT, '7')).author!.association, 'outside', 'a case a contact made is outside');
  assert.deepStrictEqual((await p.get(ACCOUNT, '9')).author, { name: 'Administrator', association: 'member' }, 'a user of the CRM this person cannot look up is a member');
  await assert.rejects(p.get(ACCOUNT, '6'), /#6 is not a case of Webship Customer/, 'a case of another account');
  await assert.rejects(p.get(ACCOUNT, '99'), /#99 is not a case this person can open/);
});

test('the writes: an update through the case\'s update text, a status with its state, an assignee, a new case for the account', async () => {
  const { p, sent } = provider();
  assert.deepStrictEqual(await p.comment(ACCOUNT, '2', 'Looked at it'), { ok: true, error: '', url: `${BASE}/#/cases/record/c2` });
  assert.deepStrictEqual([last(sent).method, last(sent).route, last(sent).body], ['PATCH', 'module', { data: { type: 'Cases', id: 'c2', attributes: { update_text: 'Looked at it', internal: 0 } } }]);
  assert.deepStrictEqual((await p.transitions(ACCOUNT, '2')).map((t) => t.id), ['status:Assigned', 'status:Pending Input', 'status:Closed', 'status:Rejected', 'status:Duplicate']);
  assert.strictEqual((await p.transition(ACCOUNT, '2', 'status:Closed')).ok, true);
  assert.deepStrictEqual(last(sent).body.data.attributes, { status: 'Closed_Closed', state: 'Closed' });
  assert.strictEqual((await p.transition(ACCOUNT, '2', 'status:Open')).ok, false, 'not a status of a case');
  assert.strictEqual((await p.assign(ACCOUNT, '2', 'viewer')).ok, true);
  assert.deepStrictEqual(last(sent).body.data.attributes, { assigned_user_id: 'u-viewer' }, 'by user name');
  assert.strictEqual((await p.assign(ACCOUNT, '2', 'me')).ok, true);
  assert.deepStrictEqual(last(sent).body.data.attributes, { assigned_user_id: 'u-dev' }, 'me is the person');
  assert.strictEqual((await p.assign(ACCOUNT, '2', 'Sales Test')).ok, true, 'a user the person cannot list, found among the assignees');
  assert.deepStrictEqual(last(sent).body.data.attributes, { assigned_user_id: 'u-sales' });
  assert.match(String((await p.assign(ACCOUNT, '2', 'Nobody Known')).error), /is not a user this person can find: SuiteCRM's API shows a user who is no administrator their own user only/);
  assert.strictEqual((await p.comment(ACCOUNT, '6', 'x')).ok, false, 'never a case of another account');
  const made = await p.create(ACCOUNT, { title: 'Webship test from the tracker', body: 'Made by the provider.' } as any);
  assert.deepStrictEqual(made, { ok: true, error: '', url: `${BASE}/#/cases/record/c20`, id: '20' });
  assert.deepStrictEqual(sent[sent.length - 2].body, { data: { type: 'Cases', attributes: { name: 'Webship test from the tracker', description: 'Made by the provider.', account_id: 'a1', status: 'Open_New', state: 'Open' } } });
  assert.deepStrictEqual([last(sent).method, last(sent).route.split('?')[0]], ['GET', 'module/Cases/c20'], 'read back for its number');
});
