// Today's progress board: furthest stage cleared today, ties by that stage's time, then by who got there first.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, tokenFor } from './helpers/harness.mjs';
import { fixture } from './helpers/fixtures.mjs';
import { kstDate } from '../src/util.js';

let S, F1, F2;
before(async () => { S = await startServer({ sample: 0, bq: false }); F1 = await fixture('s1'); F2 = await fixture('s2'); });
after(() => S.close());

async function clear(p, f, over = {}) {
  const st = await S.call('/v1/runs', { method: 'POST', token: p.token, body: { stage: f.key, mapHash: f.mapHash } });
  assert.equal(st.status, 200, JSON.stringify(st.body));
  await S.backdate(st.body.runId, f.t + 5);
  return S.call(`/v1/runs/${st.body.runId}/finish`, { method: 'POST', token: p.token, body: { result: 'clear', t: f.t, got: f.got, deaths: 0, inputs: f.inputs, ...over } });
}

test('a real clear puts me on today\'s board with the stage and its time', async () => {
  const a = await S.player('hashPROG00001');
  const empty = await S.call('/v1/daily-progress', { token: a.token });
  assert.equal(empty.status, 200); assert.equal(empty.body.me, null); assert.equal(empty.body.day, kstDate(Date.now()));
  assert.equal((await clear(a, F1)).status, 200);
  let r = await S.call('/v1/daily-progress', { token: a.token });
  assert.equal(r.body.me.stage, 1); assert.equal(r.body.me.rank, 1);
  assert.equal(r.body.top[0].nick, a.nick); assert.equal(r.body.top[0].me, true);
  assert.equal((await clear(a, F2)).status, 200);
  r = await S.call('/v1/daily-progress', { token: a.token });
  assert.equal(r.body.me.stage, 2); assert.ok(Math.abs(r.body.me.t - F2.t) < 0.02, JSON.stringify(r.body.me));
  // replaying stage 1 doesn't move me back
  await clear(a, F1);
  r = await S.call('/v1/daily-progress', { token: a.token });
  assert.equal(r.body.me.stage, 2);
  assert.ok(!JSON.stringify(r.body).includes('hashPROG'), 'no hash in the answer');
});

test('rejected clears do not count; order is stage, then time, then first', async () => {
  const b = await S.player('hashPROG00002');
  const bad = await clear(b, F2, { inputs: { v: 1, ticks: F2.inputs.ticks, d: [] } });
  assert.equal(bad.body.status, 'rejected');
  const r0 = await S.call('/v1/daily-progress', { token: b.token });
  assert.equal(r0.body.me, null);
  // synthetic rows to check the order
  const day = kstDate(Date.now()), st = [];
  const rows = [['uP1', 5, 20.5, 3], ['uP2', 5, 18.2, 2], ['uP3', 7, 40.0, 1], ['uP4', 5, 18.2, 1], ['uP5', 9, 50, 9]];
  for (const [id, stage, t, at] of rows) {
    st.push(S.db.prepare('INSERT INTO users (id,hash_hmac,nick,status,created_at) VALUES (?,?,?,?,?)').bind(id, 'h' + id, 'n' + id, 'ok', 1));
    st.push(S.db.prepare('INSERT INTO daily_progress (day,user_id,stage,t,at,listed) VALUES (?,?,?,?,?,?)').bind(day, id, stage, t, at, id === 'uP5' ? 0 : 1));
  }
  // yesterday's row stays off today's board
  st.push(S.db.prepare('INSERT INTO daily_progress (day,user_id,stage,t,at,listed) VALUES (?,?,?,?,?,1)').bind(day - 1, 'uP1', 99, 1, 1));
  await S.db.batch(st);
  const r = await S.call('/v1/daily-progress?top=10', { token: tokenFor('uP4') });
  const order = r.body.top.map(x => x.nick);
  assert.deepEqual(order.slice(0, 4), ['nuP3', 'nuP4', 'nuP2', 'nuP1'], order.join(','));
  assert.ok(!order.includes('nuP5'), 'hidden players stay off');
  assert.equal(r.body.me.rank, 2);
  assert.equal(r.body.top.find(x => x.nick === 'nuP4').me, true);
});

test('deleting my data takes me off today\'s board', async () => {
  const c = await S.player('hashPROG00003');
  await clear(c, F1);
  assert.equal((await S.call('/v1/me', { method: 'DELETE', token: c.token })).status, 200);
  const n = await S.db.prepare('SELECT count(*) AS n FROM daily_progress WHERE user_id=(SELECT id FROM users WHERE nick=?)').bind(c.nick).first();
  assert.equal(n.n, 0);
});
