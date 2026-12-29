import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, tokenFor } from './helpers/harness.mjs';
import { fixture } from './helpers/fixtures.mjs';
import { buildDef, dailyKey } from '../src/stages.js';
import { scoreOf } from '../src/score.js';

let S, F1, F2, F13, FD;
const ORIGIN = 'https://jumpingball.apps.tossmini.com';
before(async () => { S = await startServer({ sample: 0 }); F1 = await fixture('s1'); F2 = await fixture('s2'); F13 = await fixture('s13'); });
after(async () => { await S.close(); });

async function clear(p, f, over = {}, opt = {}) {
  const st = await S.call('/v1/runs', { method: 'POST', token: p.token, body: { stage: f.key, mapHash: f.mapHash } });
  assert.equal(st.status, 200, JSON.stringify(st.body));
  if (opt.backdate !== false) await S.backdate(st.body.runId, f.t + 5);
  const body = { result: 'clear', t: f.t, got: f.got, deaths: 0, inputs: f.inputs, ...over };
  return { runId: st.body.runId, ...(await S.call(`/v1/runs/${st.body.runId}/finish`, { method: 'POST', token: p.token, body })) };
}

test('session: token, same hash -> same user, stub rejects bad hash, CORS', async () => {
  const a = await S.player('hashAAAAAAAA1'), b = await S.player('hashAAAAAAAA1');
  assert.ok(a.token && a.nick.match(/^.+공\d{4}$/));
  assert.equal(a.nick, b.nick);
  assert.equal(a.listed, true);
  assert.match(a.dailyKey, /^d20\d{6}$/);
  const bad = await S.call('/v1/session', { method: 'POST', body: { hash: 'badhash12345' }, ip: '10.1.1.1' });
  assert.equal(bad.status, 401); assert.equal(bad.body.error, 'toss_rejected');
  assert.equal((await S.call('/v1/session', { method: 'POST', body: { hash: 'x' }, ip: '10.1.1.2' })).status, 400);
  // the raw hash is not stored
  const row = await S.db.prepare('SELECT hash_hmac FROM users LIMIT 1').first();
  assert.ok(!row.hash_hmac.includes('hashAAAA'));
  const ok = await S.call('/v1/health', { origin: ORIGIN });
  assert.equal(ok.headers.get('access-control-allow-origin'), ORIGIN);
  assert.equal((await S.call('/v1/health', { origin: 'https://evil.example' })).status, 403);
  assert.equal((await S.call('/v1/runs', { method: 'OPTIONS', origin: 'https://jumpingball.private-apps.tossmini.com' })).status, 204);
});

test('tokens: missing, forged, expired', async () => {
  assert.equal((await S.call('/v1/me')).status, 401);
  const p = await S.player('hashTOKEN0001');
  const [body, sig] = p.token.split('.');
  assert.equal((await S.call('/v1/me', { token: body + '.' + sig.slice(0, -2) + (sig.endsWith('AA') ? 'BB' : 'AA') })).status, 401);
  const fake = Buffer.from(JSON.stringify({ u: 'uSOMEONEELSE', exp: Date.now() + 1e7, v: 1 })).toString('base64url');
  assert.equal((await S.call('/v1/me', { token: fake + '.' + sig })).status, 401);
  assert.equal((await S.call('/v1/me', { token: p.token })).status, 200);
  const uid = JSON.parse(Buffer.from(body, 'base64url')).u;
  const exp = await S.call('/v1/me', { token: tokenFor(uid, Date.now() - 1000) });
  assert.equal(exp.status, 401); assert.equal(exp.body.error, 'token_expired');
  assert.equal((await S.call('/v1/me', { token: tokenFor(uid, Date.now() + 1e6, 'wrong-secret') })).status, 401);
});

test('stage definitions come from the game code', async () => {
  const p = await S.player('hashSTAGES001');
  const r = await S.call('/v1/stages/s13', { token: p.token });
  const d = await buildDef('s13');
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { key: 's13', mapHash: d.map_hash, par: d.par, stars: d.stars, max: d.stars * 100 + 1000, genVersion: 'fixed' });
  assert.equal((await S.call('/v1/stages/s0', { token: p.token })).status, 404);
  assert.equal((await S.call('/v1/stages/d20261340', { token: p.token })).status, 404);
  const today = await S.call('/v1/stages/' + dailyKey(Date.now()), { token: p.token });
  assert.equal(today.status, 200);
});

test('a real clear is scored by the server, replayed and ranked', async () => {
  const p = await S.player('hashCLEAR0001');
  const r = await clear(p, F1, { score: 999999 });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const want = scoreOf(F1.par, F1.t, F1.got);
  assert.equal(r.body.status, 'ok');
  assert.equal(r.body.verified, true);
  assert.equal(r.body.score, want.total);
  assert.equal(r.body.bonus, want.bonus);
  assert.equal(r.body.rank, 1); assert.equal(r.body.of, 1);
  assert.equal(r.body.top[0].me, true);
  assert.equal(r.body.total, want.total);
  // input log kept in R2 for a top-100 clear
  const run = await S.db.prepare('SELECT inputs_key, verified FROM runs WHERE id=?').bind(r.runId).first();
  assert.equal(run.verified, 1); assert.ok(run.inputs_key);
  // resending the same finish returns the same answer and counts nothing twice
  const again = await S.call(`/v1/runs/${r.runId}/finish`, { method: 'POST', token: p.token, body: { result: 'clear', t: F1.t, got: F1.got, inputs: F1.inputs } });
  assert.equal(again.body.repeat, true); assert.equal(again.body.score, want.total);
  const b = await S.call('/v1/boards/s1', { token: p.token });
  assert.equal(b.body.of, 1);
});

test('tampering is rejected', async () => {
  const p = await S.player('hashCHEAT0001');
  // faster time than the inputs give
  let r = await clear(p, F2, { t: +(F2.t - 0.5).toFixed(2) });
  assert.equal(r.body.status, 'rejected'); assert.equal(r.body.reason, 'replay_time');
  // fewer ticks claimed
  r = await clear(p, F2, { inputs: { ...F2.inputs, ticks: F2.inputs.ticks - 30 } });
  assert.equal(r.body.status, 'rejected');
  // more stars than the map has
  r = await clear(p, F2, { got: F2.stars + 1 });
  assert.equal(r.status, 400);
  // stars the replay didn't collect
  r = await clear(p, F13, { got: F13.got, inputs: { ...F13.inputs, d: F13.inputs.d.slice(0, 3) } });
  assert.equal(r.body.status, 'rejected'); assert.match(r.body.reason, /^replay_/);
  // another stage's inputs
  r = await clear(p, F2, { inputs: F1.inputs, t: F1.t, got: F1.got });
  assert.equal(r.body.status, 'rejected'); assert.match(r.body.reason, /^replay_/);
  // wrong map at start
  const st = await S.call('/v1/runs', { method: 'POST', token: p.token, body: { stage: 's2', mapHash: 'deadbeefdeadbeef' } });
  assert.equal(st.status, 409); assert.equal(st.body.error, 'map_mismatch'); assert.equal(st.body.mapHash, F2.mapHash);
  // finished faster than real time allows (no backdate: 0 s after start for a 5 s clear)
  r = await clear(p, F2, {}, { backdate: false });
  assert.equal(r.body.status, 'rejected'); assert.equal(r.body.reason, 'clock');
  // broken input log
  r = await clear(p, F2, { inputs: { v: 1, ticks: 100, d: [[5, 1], [3, 0]] } });
  assert.equal(r.body.reason, 'inputs_entry');
  // a top-100 clear with no inputs is held, not ranked
  r = await clear(p, F2, { inputs: undefined });
  assert.equal(r.body.status, 'pending'); assert.equal(r.body.reason, 'needs_inputs');
  const b = await S.call('/v1/boards/s2', { token: p.token });
  assert.equal(b.body.of, 0);
  // too fast for the par without a replay: held
  const f = { ...F2 };
  r = await clear(p, f, { t: +(F2.par * 0.5).toFixed(2), inputs: undefined });
  assert.equal(r.body.status, 'pending');
  // someone else's run
  const q = await S.player('hashCHEAT0002');
  const st2 = await S.call('/v1/runs', { method: 'POST', token: p.token, body: { stage: 's2', mapHash: F2.mapHash } });
  assert.equal((await S.call(`/v1/runs/${st2.body.runId}/finish`, { method: 'POST', token: q.token, body: { result: 'clear', t: F2.t, got: F2.got } })).status, 404);
  // a daily key that isn't today
  assert.equal((await S.call('/v1/runs', { method: 'POST', token: p.token, body: { stage: 'd20260101', mapHash: 'x' } })).body.error, 'daily_closed');
  // the honest clear still works after all that
  r = await clear(p, F2);
  assert.equal(r.body.status, 'ok'); assert.equal(r.body.rank, 1);
});

test('fail and quit close the run without scoring', async () => {
  const p = await S.player('hashFAIL00001');
  const st = await S.call('/v1/runs', { method: 'POST', token: p.token, body: { stage: 's1', mapHash: F1.mapHash } });
  const r = await S.call(`/v1/runs/${st.body.runId}/finish`, { method: 'POST', token: p.token, body: { result: 'fail', deaths: 3 } });
  assert.deepEqual(r.body, { status: 'closed' });
});

test('ties go to whoever got there first; pending users stay off the board until Toss confirms them', async () => {
  const a = await S.player('hashTIE000001'), b = await S.player('hashTIE000002');
  await clear(a, F13); const rb = await clear(b, F13);
  assert.equal(rb.body.rank, 2); assert.equal(rb.body.of, 2);
  const c = await S.player('downTIE000003');
  assert.equal(c.listed, false);
  const rc = await clear(c, F13);
  assert.equal(rc.body.status, 'ok'); assert.equal(rc.body.listed, false); assert.equal(rc.body.rank, null); assert.equal(rc.body.of, 2);
  // Toss comes back: the next session verifies and lists the earlier best
  await S.restart({ TOSS_STUB_DOWN: 'nothing' });
  const c2 = await S.player('downTIE000003');
  assert.equal(c2.listed, true);
  const bd = await S.call('/v1/boards/s13?top=5&around=1', { token: c2.token });
  assert.equal(bd.body.of, 3); assert.equal(bd.body.me.rank, 3);
  await S.restart({ TOSS_STUB_DOWN: 'down' });
});

test('rate limits', async () => {
  const p = await S.player('hashRATE00001');
  let last;
  for (let i = 0; i < 21; i++) last = await S.call('/v1/runs', { method: 'POST', token: p.token, body: { stage: 's1', mapHash: F1.mapHash } });
  assert.equal(last.status, 429); assert.equal(last.body.error, 'rate_limited'); assert.ok(last.headers.get('retry-after'));
  let s;
  for (let i = 0; i < 11; i++) s = await S.call('/v1/session', { method: 'POST', body: { hash: 'hashRATEIP' + i + 'xx' }, ip: '10.77.0.1' });
  assert.equal(s.status, 429);
});

test('me: read and delete', async () => {
  const p = await S.player('hashDELETE001');
  await clear(p, F1);
  const before = (await S.call('/v1/boards/s1', { token: p.token })).body.of;
  const me = await S.call('/v1/me', { token: p.token });
  assert.equal(me.body.bests.length, 1); assert.equal(me.body.bests[0].stage, 's1');
  const del = await S.call('/v1/me', { method: 'DELETE', token: p.token });
  assert.equal(del.body.deleted, true);
  assert.equal((await S.call('/v1/me', { token: p.token })).status, 401);
  const q = await S.player('hashDELETE002');
  assert.equal((await S.call('/v1/boards/s1', { token: q.token })).body.of, before - 1);
  assert.ok(await S.db.prepare('SELECT * FROM deletions').first());
});

test('admin: ban hides a player, unban brings them back; needs the admin token', async () => {
  const p = await S.player('hashBAN000001');
  const r = await clear(p, F1);
  const uid = (await S.db.prepare('SELECT user_id FROM runs WHERE id=?').bind(r.runId).first()).user_id;
  const of = (await S.call('/v1/boards/s1', { token: p.token })).body.of;
  assert.equal((await S.call('/v1/admin/ban', { method: 'POST', body: { userId: uid } })).status, 404);
  assert.equal((await S.call('/v1/admin/ban', { method: 'POST', body: { userId: uid }, headers: { authorization: 'Bearer test-admin' } })).status, 200);
  assert.equal((await S.call('/v1/me', { token: p.token })).status, 403);
  const q = await S.player('hashBAN000002');
  assert.equal((await S.call('/v1/boards/s1', { token: q.token })).body.of, of - 1);
  await S.call('/v1/admin/ban', { method: 'POST', body: { userId: uid, ban: false }, headers: { authorization: 'Bearer test-admin' } });
  assert.equal((await S.call('/v1/boards/s1', { token: q.token })).body.of, of);
  const held = await S.call('/v1/admin/held', { headers: { authorization: 'Bearer test-admin' } });
  assert.ok(held.body.some(x => x.reason === 'replay_time'));
});
