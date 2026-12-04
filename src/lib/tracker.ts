/**
 * SuiteCRM, as a provider of the tracker family (@webship.co/workspace-tracker): the cases of a SuiteCRM site, through
 * SuiteCRM's own REST API (V8, part of its free core), with an OAuth2 client (client credentials) assigned to a person.
 * A token of that client acts as that person, with the person's full rights: SuiteCRM's roles and security groups
 * decide what it sees and may change, and its writes show the person as their author. Deleting the client
 * (`cmd-tools-suitecrm-cli.sh <site> --disconnect <user name>`) is how to cut the access.
 *
 * The client's secret never goes on a command line: the token request goes through curl with its body in a file only
 * this user reads, removed after; the token, kept in memory for its lifetime, goes the same way in a headers file.
 *
 * `--connect <user name>` makes the client of a person of a site this workspace built. A site outside the workspace
 * works too, with an explicit address and a client the person made there.
 *
 * A scope is an account, by its name ("Webship Customer"): SuiteCRM's API reads no security group, so a project works
 * for a customer account; the person's own rights limit the cases to its groups. An item is a case, by its number
 * ("12"), the same on the whole site.
 *
 * Reads: the open cases of the account (state Open), mine (assigned to the person), assigned to someone, and a search
 * (the subject, or a number); one case: its description, status, assignee and account. SuiteCRM's API shows a user who
 * is no administrator their own user only: someone else is found among the assignees of the account's cases. SuiteCRM's API gives no case
 * updates (their module is not one the API serves), so a case's thread is read on the site.
 *
 * Standing: an administrator of the site is an owner, another user a member; a case without a user of the CRM behind
 * it (made by a contact through the portal or an email) is outside, so the base keeps it analyze-only unless a person
 * confirms.
 *
 * Writes, which the base offers only with writes on, each after a person's click: a comment is an UPDATE on the case
 * (through the case's own update text, as SuiteCRM's case form posts one), a status, an assignee, and a new case for
 * the account.
 */

import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import type { PluginApi } from '@webship.co/workspace-plugin-api';
import type { Person, TrackerItem, TrackerItemFull, TrackerProvider, TrackerScope, WriteResult } from '@webship.co/workspace-tracker';

/** A case: its number, with or without "#". */
export const ITEM_RE = /^#?([1-9][0-9]{0,9})$/;
/** An account's name, as a scope. */
const NAME_RE = /^[^\u0000-\u001f\u007f]{1,150}$/;
/** How long the person, an account and its people are kept before they are asked again. */
const KEEP_MS = 5 * 60 * 1000;
/** SuiteCRM's statuses of a case, by the name its list shows: their value and the state they belong to. */
export const STATUSES: Record<string, [string, string]> = {
  'New': ['Open_New', 'Open'], 'Assigned': ['Open_Assigned', 'Open'], 'Pending Input': ['Open_Pending Input', 'Open'],
  'Closed': ['Closed_Closed', 'Closed'], 'Rejected': ['Closed_Rejected', 'Closed'], 'Duplicate': ['Closed_Duplicate', 'Closed'],
};
/** A status value as its list shows it. */
export const statusName = (value: unknown) => Object.keys(STATUSES).find((k) => STATUSES[k][0] === String(value || '')) || String(value || '');

const configured = (v: unknown) => { const s = String(v == null ? '' : v).trim(); return s && s !== 'CHANGE_ME' ? s : ''; };

/** How a case's status reads: New and Assigned are open, Pending Input is work going on, the closed ones are done. */
export function stateClassOf(status: unknown): TrackerItem['stateClass'] {
  const s = String(status || '');
  if (!s) return undefined;
  if (s.startsWith('Closed')) return 'done';
  return s === 'Open_Pending Input' ? 'doing' : 'open';
}

/** A case of the site's answer (a JSON:API resource), as the base reads an item. */
export function itemOf(c: any, base: string): TrackerItem {
  const a = (c && c.attributes) || {};
  const assignee = a.assigned_user_name ? String(a.assigned_user_name) : '';
  return {
    id: String(a.case_number),
    title: String(a.name || ''),
    url: `${base}/#/cases/record/${encodeURIComponent(String(c.id))}`,
    state: statusName(a.status),
    stateClass: stateClassOf(a.status),
    assignees: assignee ? [assignee] : [],
    labels: [],
    ...(a.account_name ? { column: String(a.account_name) } : {}),
    updated: a.date_modified ? String(a.date_modified) : undefined,
  };
}

export function suitecrmTracker(api: PluginApi): TrackerProvider {
  const lib = api.lib;
  const settings = () => api.settings.read() || {};
  const base = () => configured(settings().url).replace(/\/+$/, '');
  const person = () => configured(settings().username);
  const clientId = () => configured(settings().client_id);
  const clientSecret = () => configured(settings().client_secret);

  // Who is asking: the site and the client, so that what is kept follows a change of either.
  const asker = () => crypto.createHash('sha1').update(`${base()}\n${clientId()}\n${person()}`).digest('hex').slice(0, 12);

  /** One curl call: the headers and the body in files only this user reads, removed after. */
  async function curl(method: string, url: string, headers: string, body?: string): Promise<{ status: number; text: string }> {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ws-suitecrm-'));
    try {
      const h = path.join(dir, 'headers');
      fs.writeFileSync(h, headers, { mode: 0o600 });
      const args = ['-sS', '-g', '-m', '30', '-X', method, '-w', '\n%{http_code}', '-H', `@${h}`];
      if (body !== undefined) {
        const b = path.join(dir, 'body');
        fs.writeFileSync(b, body, { mode: 0o600 });
        args.push('--data-binary', `@${b}`);
      }
      args.push(url);
      const r = await lib.run('curl', args, process.env.HOME || '/', { timeoutMs: 40 * 1000, env: process.env });
      const out = String(r.stdout || '');
      const at = out.lastIndexOf('\n');
      const status = Number(out.slice(at + 1)) || 0;
      if (!status) throw new Error(lib.cliError(String(r.stderr || 'curl did not answer')));
      return { status, text: at >= 0 ? out.slice(0, at) : out };
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  }

  let token: { key: string; value: string; until: number } | null = null;
  /** A token of the client (client credentials), kept in memory until shortly before it ends. */
  async function bearer(): Promise<string> {
    if (token && token.key === asker() && Date.now() < token.until) return token.value;
    const body = new URLSearchParams({ grant_type: 'client_credentials', client_id: clientId(), client_secret: clientSecret() }).toString();
    const r = await curl('POST', `${base()}/legacy/Api/access_token`, 'Accept: application/json\nContent-Type: application/x-www-form-urlencoded\n', body);
    let data: any = null;
    try { data = JSON.parse(r.text); } catch (_) { data = null; }
    if (r.status !== 200 || !data || !data.access_token) throw new Error(`SuiteCRM refused the OAuth2 client (${r.status}): connect again (the site's tool --connect <user name>)`);
    token = { key: asker(), value: String(data.access_token), until: Date.now() + Math.max(30, Number(data.expires_in || 3600) - 60) * 1000 };
    return token.value;
  }

  /** One call of the V8 API with the client's token. */
  async function rest(method: string, route: string, body?: unknown): Promise<any> {
    const headers = `Authorization: Bearer ${await bearer()}\nAccept: application/vnd.api+json\nContent-Type: application/vnd.api+json\n`;
    const r = await curl(method, `${base()}/legacy/Api/V8/${String(route).replace(/^\/+/, '')}`, headers, body === undefined ? undefined : JSON.stringify(body));
    let data: any = null;
    try { data = r.text.trim() ? JSON.parse(r.text) : {}; } catch (_) { data = null; }
    const where = String(route).split('?')[0];
    const detail = data && data.errors && data.errors.detail ? `: ${String(data.errors.detail).replace(/^\[SuiteCRM\]\s*/, '')}` : '';
    if (r.status === 401) { token = null; throw new Error(`SuiteCRM refused the client's token (${r.status}): connect again`); }
    if (r.status === 400 || r.status === 403) throw new Error(`SuiteCRM refused ${method} ${where} to this person (${r.status})${detail}`);
    if (r.status === 404) throw new Error(`SuiteCRM has no ${where} (${r.status})`);
    if (r.status < 200 || r.status >= 300 || data === null) throw new Error(`SuiteCRM answered ${r.status} to ${method} ${where}${detail}`);
    return data;
  }

  const kept = new Map<string, { at: number; value: unknown }>();
  async function keep<T>(what: string, make: () => Promise<T>): Promise<T> {
    const key = `${asker()}:${what}`;
    const hit = kept.get(key);
    if (hit && Date.now() - hit.at < KEEP_MS) return hit.value as T;
    const value = await make();
    kept.set(key, { at: Date.now(), value });
    return value;
  }

  const enc = encodeURIComponent;
  /** The person the client acts for (settings: username): its id and full name. */
  const personUser = () => keep('person', async () => {
    const p = person();
    if (!p) return null;
    const d = await rest('GET', `module/Users?filter[user_name][eq]=${enc(p)}&fields[Users]=full_name`);
    const u = (d.data || [])[0];
    return u ? { id: String(u.id), name: String((u.attributes || {}).full_name || p) } : null;
  });
  /** An account by its name, among the ones the person may see. */
  const accountOf = (scope: TrackerScope) => keep(`account:${scope.id}`, async () => {
    const d = await rest('GET', `module/Accounts?filter[name][eq]=${enc(scope.id)}&fields[Accounts]=name`);
    const a = (d.data || [])[0];
    if (!a) throw new Error(`${scope.id} is not an account this person may see`);
    return String(a.id);
  });
  /** A user by user name or full name, and whether it administers the site. */
  async function userNamed(who: string): Promise<{ id: string; name: string; admin: boolean }> {
    const w = who.trim();
    if (w.toLowerCase() === 'me') {
      const p = await personUser();
      if (!p) throw new Error(`no person in ${api.settings.file} (username) to stand for "me"`);
      return { ...p, admin: false };
    }
    // By user name first, then by full name (its first word the first name, the rest the last name).
    const [first, ...others] = w.split(' ');
    const asks = [`filter[user_name][eq]=${enc(w)}`];
    if (others.length) asks.push(`filter[first_name][eq]=${enc(first)}&filter[last_name][eq]=${enc(others.join(' '))}`);
    for (const ask of asks) {
      const d = await rest('GET', `module/Users?${ask}&fields[Users]=full_name,is_admin`);
      const u = (d.data || [])[0];
      if (u) return { id: String(u.id), name: String((u.attributes || {}).full_name || w), admin: !!Number((u.attributes || {}).is_admin) };
    }
    throw new Error(`${who} is not a user of the site this person may assign to`);
  }
  /**
   * A user by name for a person who is no administrator: SuiteCRM's API shows such a person their own user only, so
   * the name is looked for among the assignees of the account's cases, which carry both the name and the id.
   */
  async function assigneeNamed(scope: TrackerScope, who: string): Promise<{ id: string; name: string }> {
    try { return await userNamed(who); } catch (_) { /* below */ }
    const d = await rest('GET', `module/Cases?filter[account_id][eq]=${enc(await accountOf(scope))}&fields[Cases]=assigned_user_id,assigned_user_name&page[size]=100`);
    const hit = ((d.data || []) as any[]).map((c) => c.attributes || {})
      .find((a) => a.assigned_user_id && String(a.assigned_user_name || '').toLowerCase() === who.trim().toLowerCase());
    if (hit) return { id: String(hit.assigned_user_id), name: String(hit.assigned_user_name) };
    throw new Error(`${who} is not a user this person can find: SuiteCRM's API shows a user who is no administrator their own user only, and the assignees of the account's cases (assign to "me", or on the site)`);
  }

  const failed = (e: unknown): WriteResult => ({ ok: false, error: String((e as Error).message || e) });
  const number = (id: string) => {
    const m = ITEM_RE.exec(String(id || '').trim());
    if (!m) throw new Error(`not a case: ${id}`);
    return m[1];
  };
  const FIELDS = 'fields[Cases]=name,case_number,status,state,assigned_user_name,assigned_user_id,account_name,account_id,date_modified,description,created_by,created_by_name,contact_created_by_id';
  /** The case behind a number, checked to be the scope's account's. */
  async function caseIn(scope: TrackerScope, id: string): Promise<any> {
    const n = number(id);
    const d = await rest('GET', `module/Cases?filter[case_number][eq]=${n}&${FIELDS}`);
    const c = (d.data || [])[0];
    if (!c) throw new Error(`#${n} is not a case this person can open`);
    if (String(c.attributes.account_id || '') !== await accountOf(scope)) throw new Error(`#${n} is not a case of ${scope.id}`);
    return c;
  }
  const urlOfId = (cid: unknown) => `${base()}/#/cases/record/${encodeURIComponent(String(cid))}`;
  const patch = (cid: string, attributes: Record<string, unknown>) => rest('PATCH', 'module', { data: { type: 'Cases', id: cid, attributes } });

  return {
    id: api.name,
    title: 'SuiteCRM',
    label: 'SUITECRM',
    noun: { one: 'case', many: 'cases' },
    capabilities: {
      views: ['open', 'mine', 'assigned', 'query'],
      comment: true, worklog: false, transition: true, labels: false, assign: true, create: true,
      request: 'none',
    },
    idPattern: ITEM_RE,
    tokenVariables: ['SUITECRM_CLIENT_SECRET'],
    secret: () => clientSecret(),
    ready: () => (!base() ? `no site address in ${api.settings.file} (url: the site's tool --connect <user name>, or the address of a SuiteCRM site and its client)`
      : !clientId() || !clientSecret() ? `no OAuth2 client in ${api.settings.file} (client_id, client_secret: the site's tool --connect <user name>, or a client with client credentials you made on the site)` : ''),
    // A workspace project has no account of its own: it remembers one, or the default is used.
    scopeOf: () => null,
    parseScope: (text) => {
      const t = String(text || '').trim();
      return NAME_RE.test(t) && base() ? { id: t, name: t, web: base() } : null;
    },
    urlOf: (_scope, id) => `${base()}/#/cases?case_number=${encodeURIComponent(String(id).replace(/^#/, ''))}`,
    account: async () => { try { const p = await personUser(); return p ? p.name : ''; } catch (_) { return ''; } },
    // The accounts the person may see.
    scopes: async () => ((await rest('GET', 'module/Accounts?fields[Accounts]=name&page[size]=100')).data || [])
      .map((a: any) => String((a.attributes || {}).name || '')).filter((n: string) => NAME_RE.test(n)).map((n: string) => ({ id: n, name: n, web: base() })),

    list: async (scope, q) => {
      const limit = Math.max(1, Math.min(q.limit, 100));
      let filter = `filter[account_id][eq]=${enc(await accountOf(scope))}`;
      if (q.view === 'query') {
        const text = String(q.text || '').trim();
        const m = ITEM_RE.exec(text);
        filter += m ? `&filter[case_number][eq]=${m[1]}` : `&filter[name][like]=${enc(`%${text}%`)}`;
      } else {
        filter += '&filter[state][eq]=Open';
        if (q.view === 'mine') {
          const p = await personUser();
          if (!p) return [];
          filter += `&filter[assigned_user_id][eq]=${enc(p.id)}`;
        } else if (q.view === 'assigned') {
          if (!q.who) return [];
          filter += `&filter[assigned_user_id][eq]=${enc((await assigneeNamed(scope, q.who)).id)}`;
        }
      }
      const d = await rest('GET', `module/Cases?${filter}&${FIELDS}&sort=-case_number&page[size]=${limit}`);
      return ((d.data || []) as any[]).map((c) => itemOf(c, base()));
    },

    get: async (scope, id) => {
      const c = await caseIn(scope, id);
      const a = c.attributes || {};
      let author: Person = { name: 'nobody (made outside the CRM\'s users)', association: 'outside' };
      if (a.created_by && !a.contact_created_by_id) {
        try {
          const u = await userNamed(String(a.created_by_name || ''));
          author = { name: u.name, association: u.admin ? 'owner' : 'member' };
        } catch (_) {
          // A user of the CRM made it, one this person may not look up (SuiteCRM's API shows a user who is no
          // administrator their own user only): inside, as a member.
          author = { name: String(a.created_by_name || 'a user of the CRM'), association: 'member' };
        }
      }
      const full: TrackerItemFull = {
        ...itemOf(c, base()),
        body: [String(a.description || ''), '', `(SuiteCRM's API gives no case updates: read the case's thread on the site, ${urlOfId(c.id)})`].join('\n').trim(),
        author,
        comments: [],
      };
      return full;
    },

    // A comment is an update on the case, posted through the case's own update text (as SuiteCRM's case form posts
    // one), by the person the client acts for; not internal, so a contact of the case may read it on the portal.
    comment: async (scope, id, markdown) => {
      try {
        const c = await caseIn(scope, id);
        await patch(String(c.id), { update_text: String(markdown || ''), internal: 0 });
        return { ok: true, error: '', url: urlOfId(c.id) };
      } catch (e) { return failed(e); }
    },
    transitions: async (scope, id) => {
      const c = await caseIn(scope, id);
      const now = statusName(c.attributes.status);
      return Object.keys(STATUSES).filter((s) => s !== now).map((s) => ({ id: `status:${s}`, name: s }));
    },
    transition: async (scope, id, to) => {
      try {
        const m = /^status:(.+)$/.exec(String(to));
        if (!m || !STATUSES[m[1]]) return { ok: false, error: `not a status of a case: ${to}` };
        const c = await caseIn(scope, id);
        await patch(String(c.id), { status: STATUSES[m[1]][0], state: STATUSES[m[1]][1] });
        return { ok: true, error: '', url: urlOfId(c.id) };
      } catch (e) { return failed(e); }
    },
    assign: async (scope, id, who) => {
      try {
        const c = await caseIn(scope, id);
        await patch(String(c.id), { assigned_user_id: (await assigneeNamed(scope, who)).id });
        return { ok: true, error: '', url: urlOfId(c.id) };
      } catch (e) { return failed(e); }
    },
    create: async (scope, item) => {
      try {
        const account = await accountOf(scope);
        const made = await rest('POST', 'module', { data: { type: 'Cases', attributes: {
          name: String(item.title || ''), description: String(item.body || ''), account_id: account, status: 'Open_New', state: 'Open',
        } } });
        const cid = made && made.data && made.data.id;
        const read = cid ? await rest('GET', `module/Cases/${enc(cid)}?fields[Cases]=case_number`) : null;
        const n = read && read.data && read.data.attributes && read.data.attributes.case_number != null ? String(read.data.attributes.case_number) : '';
        return n ? { ok: true, error: '', url: urlOfId(cid), id: n } : { ok: false, error: 'SuiteCRM made no case (its answer had no number)' };
      } catch (e) { return failed(e); }
    },
  };
}
