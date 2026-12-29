// Local load test: N players at once over real HTTP against the Worker in Miniflare (workerd + local D1).
// Each player: session -> stage info -> start -> wait the real play time -> finish with inputs -> board -> 2 event batches.
// usage: node scripts/loadtest.mjs [players=300] [rounds=2]
import { startServer } from '../test/helpers/harness.mjs';
import { fixture } from '../test/helpers/fixtures.mjs';

const N = +(process.argv[2] || 300), ROUNDS = +(process.argv[3] || 2);
const S = await startServer({ port: 0 });
const base = String(S.url).replace(/\/$/, '');
const F = await Promise.all(['s1', 's2', 's13'].map(fixture));
const lat = {}, errs = {};
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function hit(name, path, { method = 'GET', body, token, ip }) {
  const t0 = performance.now();
  const h = { 'cf-connecting-ip': ip, 'content-type': 'application/json' }; if (token) h.authorization = 'Bearer ' + token;
  let status = 0, j = null;
  try { const r = await fetch(base + path, { method, headers: h, body: body ? JSON.stringify(body) : undefined }); status = r.status; j = await r.json(); }
  catch (e) { status = 'net:' + e.code; }
  (lat[name] ||= []).push(performance.now() - t0);
  if (!(status >= 200 && status < 300)) { const k = name + ' ' + status + ' ' + (j && j.error || ''); errs[k] = (errs[k] || 0) + 1; }
  return j;
}
const results = { ok: 0, pending: 0, rejected: 0, other: 0, verified: 0 };
async function player(i) {
  const ip = `10.${(i >> 16) & 255}.${(i >> 8) & 255}.${i & 255}`;
  const s = await hit('session', '/v1/session', { method: 'POST', body: { hash: 'load' + String(i).padStart(8, '0') }, ip });
  if (!s || !s.token) return;
  for (let r = 0; r < ROUNDS; r++) {
    const f = F[(i + r) % F.length];
    await hit('stage', '/v1/stages/' + f.key, { token: s.token, ip });
    const st = await hit('start', '/v1/runs', { method: 'POST', body: { stage: f.key, mapHash: f.mapHash }, token: s.token, ip });
    if (!st || !st.runId) continue;
    await sleep(f.t / 1.4 * 1000 + Math.random() * 1500); // fastest speed setting: real time = game time / 1.4
    const fin = await hit('finish', `/v1/runs/${st.runId}/finish`, { method: 'POST', body: { result: 'clear', t: f.t, got: f.got, inputs: f.inputs }, token: s.token, ip });
    if (fin) { results[fin.status in results ? fin.status : 'other']++; if (fin.verified) results.verified++; }
    await hit('board', `/v1/boards/${f.key}?top=3&around=2`, { token: s.token, ip });
    const now = Date.now();
    await hit('events', '/v1/events', { method: 'POST', body: { events: Array.from({ length: 20 }, (_, k) => ({ e: 'stage_start', ts: now - k * 10, stage: +f.key.slice(1), sid: 's' + i, k })) }, token: s.token, ip });
  }
}
const t0 = performance.now();
await Promise.all(Array.from({ length: N }, (_, i) => sleep(Math.random() * 300).then(() => player(i))));
const wall = (performance.now() - t0) / 1000;
await sleep(3000);
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p / 100 * s.length))].toFixed(0) : '-'; };
const report = { players: N, rounds: ROUNDS, wall_s: +wall.toFixed(1), requests: Object.values(lat).reduce((a, b) => a + b.length, 0), finish: results, errors: errs, latency_ms: {} };
for (const [k, v] of Object.entries(lat)) report.latency_ms[k] = { n: v.length, p50: +pct(v, 50), p95: +pct(v, 95), p99: +pct(v, 99), max: +pct(v, 100) };
const of = {}; for (const f of F) of[f.key] = (await S.db.prepare('SELECT coalesce(sum(n),0) n FROM score_hist WHERE stage_key=?').bind(f.key).first()).n;
const dist = {}; for (const f of F) dist[f.key] = (await S.db.prepare('SELECT count(*) n FROM best_scores WHERE stage_key=?').bind(f.key).first()).n;
report.board_counts_hist = of; report.board_counts_rows = dist;
report.bigquery_rows = S.bq.st.rows.size;
console.log(JSON.stringify(report, null, 1));
await S.close();
