// 0.9.4 worlds: the jelly block (J) bounces higher, the firefly block (F) goes out and comes back.
// Clears on maps with them are replayed with the same physics the phones run.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from './helpers/harness.mjs';
import { fixture } from './helpers/fixtures.mjs';
import { TT } from '../src/shared/game.js';

let S;
before(async () => { S = await startServer({ sample: 0 }); });
after(async () => { await S.close(); });

test('jelly bounces higher than a plain block', () => {
  const peak = c => { const st = TT.load({ m: ['*....', '..S..', '.....', '.....', '.....', '.....', '.....', '.....', '..' + c + '..', '#####'] });
    let top = 99, landed = 0; for (let i = 0; i < 240 * 3 && st.play; i++) { TT.step(st, 1 / 240, 0); if (st.ev.length) { if (st.ev.includes('bounce') || st.ev.includes('jelly')) landed++; st.ev.length = 0; } if (landed && st.y < top) top = st.y; } return 8 - top; };
  const plain = peak('#'), jelly = peak('J');
  assert.ok(jelly > plain + 1.2, `jelly ${jelly} plain ${plain}`);
});

test('firefly block goes out and lights again, never inside the ball', () => {
  const st = TT.load({ m: ['......*', '.S.....', '.......', 'FFFFFFF', '.......'] });
  const seen = new Set();
  for (let i = 0; i < 240 * 6; i++) { TT.step(st, 1 / 240, 0); seen.add(st.m[3][3]); if (st.m[3][1] === 'F') { const R = TT.K.R; assert.ok(!(st.y + R > 3 && st.y - R < 4 && st.x + R > 1 && st.x - R < 2)); } if (!st.play) break; }
  assert.ok(seen.has('F') && seen.has('f'));
});

for (const key of ['s6', 's17']) {
  test(`a clear on ${key} is replayed and verified`, async () => {
    const f = await fixture(key);
    const p = await S.player('hashWORLD' + key.padEnd(4, '0'));
    const st = await S.call('/v1/runs', { method: 'POST', token: p.token, body: { stage: key, mapHash: f.mapHash } });
    assert.equal(st.status, 200, JSON.stringify(st.body));
    await S.backdate(st.body.runId, f.t + 5);
    const r = await S.call(`/v1/runs/${st.body.runId}/finish`, { method: 'POST', token: p.token, body: { result: 'clear', t: f.t, got: f.got, deaths: 0, inputs: f.inputs } });
    assert.equal(r.body.status, 'ok', JSON.stringify(r.body)); assert.equal(r.body.verified, true);
    // the same inputs claiming one more star are refused
    const st2 = await S.call('/v1/runs', { method: 'POST', token: p.token, body: { stage: key, mapHash: f.mapHash } });
    await S.backdate(st2.body.runId, f.t + 5);
    const r2 = await S.call(`/v1/runs/${st2.body.runId}/finish`, { method: 'POST', token: p.token, body: { result: 'clear', t: f.t - 1, got: f.got, deaths: 0, inputs: f.inputs } });
    assert.notEqual(r2.body.verified, true);
  });
}
