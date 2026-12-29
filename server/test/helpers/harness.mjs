// Runs the Worker locally in Miniflare (workerd + local D1, R2, Queue, rate limits) with a stub BigQuery.
import { Miniflare } from 'miniflare';
import { build } from 'esbuild';
import { readFileSync, readdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { generateKeyPairSync, createVerify } from 'node:crypto';

let bundled = null;
async function bundle() {
  if (bundled) return bundled;
  const r = await build({ entryPoints: [fileURLToPath(new URL('../../src/index.js', import.meta.url))], bundle: true, format: 'esm', write: false, platform: 'neutral', target: 'es2022' });
  return (bundled = r.outputFiles[0].text);
}

// stands in for oauth2.googleapis.com and bigquery.googleapis.com; checks the JWT signature like Google would
export async function bqStub() {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const sa = { client_email: 'events-writer@test.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) };
  const st = { rows: new Map(), inserts: 0, tokens: 0, queries: [], failNext: 0, badJwt: 0 };
  const srv = createServer((req, res) => {
    let b = ''; req.on('data', c => b += c); req.on('end', () => {
      const send = (code, o) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
      if (req.url === '/token') {
        const jwt = new URLSearchParams(b).get('assertion') || ''; const [h, c, s] = jwt.split('.');
        const v = createVerify('RSA-SHA256'); v.update(h + '.' + c);
        if (!v.verify(publicKey, Buffer.from(s, 'base64url'))) { st.badJwt++; return send(401, { error: 'invalid_grant' }); }
        st.tokens++; return send(200, { access_token: 'tok' + st.tokens, expires_in: 3600 });
      }
      if (req.headers.authorization !== 'Bearer tok' + st.tokens) return send(401, { error: 'auth' });
      if (/\/insertAll$/.test(req.url)) {
        if (st.failNext > 0) { st.failNext--; return send(503, { error: 'backend' }); }
        const j = JSON.parse(b); st.inserts++;
        for (const r of j.rows) if (!st.rows.has(r.insertId)) st.rows.set(r.insertId, r.json);
        return send(200, { kind: 'bigquery#tableDataInsertAllResponse' });
      }
      if (/\/queries$/.test(req.url)) { st.queries.push(JSON.parse(b)); return send(200, { jobComplete: true }); }
      send(404, {});
    });
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + srv.address().port;
  return { st, sa, base, close: () => new Promise(r => srv.close(r)) };
}

export async function startServer(o = {}) {
  const bq = o.bq === false ? null : await bqStub();
  const persist = mkdtempSync(join(tmpdir(), 'jb-'));
  const bindings = {
    LOCAL_DEV: '1', TOSS_VERIFY: 'stub', TOSS_STUB_DOWN: 'down',
    TOKEN_SECRET: 'test-token-secret-0123456789abcdef', HASH_SECRET: 'test-hash-secret-0123456789abcdef', ADMIN_TOKEN: 'test-admin',
    ALLOWED_ORIGINS: 'https://jumpingball.apps.tossmini.com,https://jumpingball.private-apps.tossmini.com',
    REPLAY_SAMPLE: String(o.sample ?? 0.05),
    ...(bq ? { BQ_SA_KEY: JSON.stringify(bq.sa), BQ_PROJECT: 'p', BQ_DATASET: 'jumpingball', BQ_TABLE: 'events', BQ_TOKEN_URL: bq.base + '/token', BQ_API_BASE: bq.base } : {}),
    ...(o.bindings || {}),
  };
  const opts = () => ({
    modules: true, script: bundled, compatibilityDate: '2025-06-01',
    d1Databases: ['DB'], r2Buckets: ['INPUTS'], d1Persist: persist + '/d1', r2Persist: persist + '/r2',
    queueProducers: { EVENTS_Q: { queueName: 'jumpingball-events' } },
    queueConsumers: { 'jumpingball-events': { maxBatchSize: 100, maxBatchTimeout: 1, maxRetries: 10 } },
    ratelimits: {
      RL_SESSION: { namespace_id: '1001', simple: { limit: 10, period: 60 } },
      RL_START: { namespace_id: '1002', simple: { limit: 20, period: 60 } },
      RL_EVENTS: { namespace_id: '1003', simple: { limit: 30, period: 60 } },
      RL_READ: { namespace_id: '1004', simple: { limit: 120, period: 60 } },
    },
    bindings, ...(o.port != null ? { port: o.port, host: '127.0.0.1' } : {}),
  });
  await bundle();
  const mf = new Miniflare(opts());
  const url = await mf.ready;
  let db = await mf.getD1Database('DB');
  const mdir = new URL('../../migrations/', import.meta.url);
  for (const f of readdirSync(mdir).filter(f => f.endsWith('.sql')).sort())
    for (const s of readFileSync(new URL(f, mdir), 'utf8').replace(/--[^\n]*/g, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(s).run();

  async function call(path, { method = 'GET', body, token, ip = '10.0.0.1', origin, headers = {} } = {}) {
    const h = { 'cf-connecting-ip': ip, ...headers };
    if (token) h.authorization = 'Bearer ' + token;
    if (origin) h.origin = origin;
    if (body !== undefined) h['content-type'] = 'application/json';
    const r = await mf.dispatchFetch('http://jb.local' + path, { method, headers: h, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
    const txt = await r.text(); let j = null; try { j = JSON.parse(txt); } catch {}
    return { status: r.status, body: j, headers: r.headers };
  }
  let ipN = 0;
  async function player(hash) {
    const r = await call('/v1/session', { method: 'POST', body: { hash, appVersion: '0.1', os: 'test' }, ip: '10.9.' + (ipN >> 8 & 255) + '.' + (ipN++ & 255) });
    if (r.status !== 200) throw new Error('session ' + r.status + JSON.stringify(r.body));
    return r.body;
  }
  // pretend a run started `sec` seconds ago, so a clear doesn't have to wait in real time
  const backdate = (runId, sec) => db.prepare('UPDATE runs SET started_at=started_at-? WHERE id=?').bind(Math.round(sec * 1000), runId).run();
  async function restart(newBindings) { Object.assign(bindings, newBindings); await mf.setOptions(opts()); db = await mf.getD1Database('DB'); }
  async function close() { await mf.dispose(); if (bq) await bq.close(); }
  return { mf, url, get db() { return db; }, call, player, backdate, restart, close, bq };
}

import { createHmac } from 'node:crypto';
// a token signed with the test secret, for users inserted straight into D1
export function tokenFor(userId, exp = Date.now() + 3600e3, secret = 'test-token-secret-0123456789abcdef') {
  const body = Buffer.from(JSON.stringify({ u: userId, exp, v: 1 })).toString('base64url');
  return body + '.' + createHmac('sha256', secret).update(body).digest('base64url');
}
