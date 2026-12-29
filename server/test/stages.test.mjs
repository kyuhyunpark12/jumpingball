// Generated stages (31+) and the daily stage, end to end; replay unit checks.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from './helpers/harness.mjs';
import { fixture } from './helpers/fixtures.mjs';
import { buildDef, dailyKey, dailySlot } from '../src/stages.js';
import { replay } from '../src/replay.js';
import { TT, generate } from '../src/shared/game.js';
import REF from '../src/shared/ref_hashes.js';

let S;
before(async () => { S = await startServer({ bq: false, sample: 0 }); });
after(() => S.close());

test('replay of a bot clear reproduces time and stars exactly, every time', async () => {
  for (const k of ['s1', 's30', 's31']) {
    const f = await fixture(k); const d = await buildDef(k);
    for (let i = 0; i < 3; i++) {
      const r = replay({ rows: d.rows, dir: d.dir, par: d.par }, f.inputs);
      assert.equal(r.win, true); assert.equal(r.got, f.got); assert.equal(r.ticks, f.inputs.ticks); assert.equal(+r.t.toFixed(2), f.t);
    }
  }
});

test('the server builds the same generated map every time, and it matches the game reference (v5)', () => {
  assert.equal(JSON.stringify(generate(33)), JSON.stringify(generate(33)));
  for (let n = 31; n <= 36; n++) assert.equal(TT.mapHash(generate(n).m), REF.stages[n], 'stage ' + n);
  TT.DAILY.forEach((d, i) => assert.equal(TT.mapHash(d.m), REF.daily[i], 'daily ' + i));
});

test('a map that differs from the reference is never stored', async () => {
  const d = await buildDef('s31');
  assert.equal(d.map_hash, REF.stages['31']);
  const saved = REF.stages['31']; REF.stages['31'] = '00000000';
  try { await assert.rejects(buildDef('s31'), e => e.code === 'generator_mismatch'); } finally { REF.stages['31'] = saved; }
});

test('daily slot follows the game rule (days since 2026-01-01, 12 maps)', () => {
  assert.equal(dailySlot(20260101), 0); assert.equal(dailySlot(20260113), 0); assert.equal(dailySlot(20261229), 362 % 12);
  assert.equal(dailyKey(Date.UTC(2026, 11, 28, 15, 30)), 'd20261229'); // 00:30 KST
});

test('a generated stage: first request builds it, then a clear is replayed and ranked', async () => {
  const f = await fixture('s31');
  const p = await S.player('hashGEN000001');
  const d = await S.call('/v1/stages/s31', { token: p.token });
  assert.equal(d.status, 200); assert.equal(d.body.mapHash, f.mapHash); assert.equal(d.body.genVersion, '6'); assert.equal(d.body.mapHash, REF.stages['31']);
  const old = await S.call('/v1/runs', { method: 'POST', token: p.token, body: { stage: 's31', mapHash: f.mapHash, genVersion: 5 } });
  assert.equal(old.status, 409); assert.equal(old.body.error, 'gen_version'); assert.equal(old.body.genVersion, '6');
  const nov = await S.call('/v1/runs', { method: 'POST', token: p.token, body: { stage: 's31', mapHash: f.mapHash } });
  assert.equal(nov.status, 409);
  const wrong = await S.call('/v1/runs', { method: 'POST', token: p.token, body: { stage: 's31', mapHash: REF.stages['32'], genVersion: 6 } });
  assert.equal(wrong.body.error, 'map_mismatch');
  const st = await S.call('/v1/runs', { method: 'POST', token: p.token, body: { stage: 's31', mh: f.mapHash, gv: 6 } });
  await S.backdate(st.body.runId, 20);
  const r = await S.call(`/v1/runs/${st.body.runId}/finish`, { method: 'POST', token: p.token, body: { result: 'clear', t: f.t, got: f.got, inputs: f.inputs } });
  assert.equal(r.body.status, 'ok'); assert.equal(r.body.verified, true); assert.equal(r.body.rank, 1);
});

test("today's daily stage", async () => {
  const key = dailyKey(Date.now());
  const f = await fixture(key);
  const p = await S.player('hashDAILY0001');
  const st = await S.call('/v1/runs', { method: 'POST', token: p.token, body: { stage: key, mapHash: f.mapHash } });
  assert.equal(st.status, 200, JSON.stringify(st.body));
  await S.backdate(st.body.runId, 20);
  const r = await S.call(`/v1/runs/${st.body.runId}/finish`, { method: 'POST', token: p.token, body: { result: 'clear', t: f.t, got: f.got, inputs: f.inputs } });
  assert.equal(r.body.status, 'ok'); assert.equal(r.body.total, 0, 'daily scores are not in the Toss total');
});

test('cron builds generated stages ahead of players', async () => {
  const w = await S.mf.getWorker();
  await w.scheduled({ cron: '*/15 * * * *' });
  const n = await S.db.prepare("SELECT count(*) AS n, max(n) AS mx FROM stage_defs WHERE kind='gen'").first();
  assert.ok(n.n >= 5, JSON.stringify(n));
});

test('stages far past anything built are refused instead of built on demand', async () => {
  const p = await S.player('hashFAR000001');
  const r = await S.call('/v1/stages/s5000', { token: p.token });
  assert.equal(r.status, 409); assert.equal(r.body.error, 'stage_not_ready');
});
