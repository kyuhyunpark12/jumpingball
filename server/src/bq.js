// Minimal BigQuery client for Workers: service-account JWT (RS256 via WebCrypto) -> OAuth token -> insertAll / query.
// BQ_SA_KEY is the service account's JSON key, stored as a Worker secret. BQ_TOKEN_URL / BQ_API_BASE exist only so tests
// can point at a local stub; leave them unset in production.
import { b64url } from './util.js';

let tok = null;
function pemToDer(pem) {
  const b = pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const bin = atob(b); const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
async function token(env) {
  if (tok && tok.exp - 60_000 > Date.now() && tok.key === env.BQ_SA_KEY) return tok.access;
  const sa = JSON.parse(env.BQ_SA_KEY);
  const url = env.BQ_TOKEN_URL || 'https://oauth2.googleapis.com/token';
  const iat = Math.floor(Date.now() / 1000);
  const enc = o => b64url(new TextEncoder().encode(JSON.stringify(o)));
  const head = enc({ alg: 'RS256', typ: 'JWT' });
  const claim = enc({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/bigquery', aud: url, iat, exp: iat + 3600 });
  const key = await crypto.subtle.importKey('pkcs8', pemToDer(sa.private_key), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(head + '.' + claim));
  const jwt = head + '.' + claim + '.' + b64url(sig);
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'grant_type=' + encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer') + '&assertion=' + jwt });
  if (!r.ok) throw new Error('bq token ' + r.status + ' ' + (await r.text()).slice(0, 200));
  const j = await r.json();
  tok = { access: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000, key: env.BQ_SA_KEY };
  return tok.access;
}
const base = env => (env.BQ_API_BASE || 'https://bigquery.googleapis.com') + '/bigquery/v2/projects/' + env.BQ_PROJECT;

/** rows: [{eid, ...}] -> throws on any row error so the queue retries the whole batch (insertId dedupes the resend) */
export async function insertRows(env, rows) {
  const t = await token(env);
  for (let i = 0; i < rows.length; i += 500) {
    const part = rows.slice(i, i + 500);
    const r = await fetch(`${base(env)}/datasets/${env.BQ_DATASET}/tables/${env.BQ_TABLE || 'events'}/insertAll`, {
      method: 'POST', headers: { authorization: 'Bearer ' + t, 'content-type': 'application/json' },
      body: JSON.stringify({ kind: 'bigquery#tableDataInsertAllRequest', skipInvalidRows: false, ignoreUnknownValues: true, rows: part.map(r => ({ insertId: r.eid, json: r })) }),
    });
    if (!r.ok) throw new Error('bq insert ' + r.status + ' ' + (await r.text()).slice(0, 300));
    const j = await r.json();
    if (j.insertErrors && j.insertErrors.length) throw new Error('bq row errors ' + JSON.stringify(j.insertErrors.slice(0, 3)));
  }
}

export async function query(env, sql, params = []) {
  const t = await token(env);
  const r = await fetch(`${base(env)}/queries`, {
    method: 'POST', headers: { authorization: 'Bearer ' + t, 'content-type': 'application/json' },
    body: JSON.stringify({ query: sql, useLegacySql: false, parameterMode: 'NAMED', queryParameters: params, timeoutMs: 20000 }),
  });
  if (!r.ok) throw new Error('bq query ' + r.status + ' ' + (await r.text()).slice(0, 300));
  return r.json();
}
