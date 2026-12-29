// Rank queries against a big synthetic board, checked against a plain sort.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, tokenFor } from './helpers/harness.mjs';

let S; const N = 3000, STAGE = 's7';
let all;
before(async () => {
  S = await startServer({ bq: false });
  let seed = 12345; const R = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  all = [];
  const st = [];
  for (let i = 0; i < N; i++) {
    const id = 'uSYN' + String(i).padStart(5, '0');
    // lots of exact ties on score, some on time too
    const score = 100 * Math.floor(R() * 6) + Math.round(R() * 100) * 10, t = Math.round((5 + R() * 10) * 4) / 4, at = 1_700_000_000_000 + Math.floor(R() * 1e6);
    all.push({ id, score, t, at, listed: R() < 0.95 ? 1 : 0 });
    st.push(S.db.prepare("INSERT INTO users (id,hash_hmac,nick,status,created_at) VALUES (?,?,?,?,?)").bind(id, 'h' + id, 'n' + i, 'ok', at));
    st.push(S.db.prepare('INSERT INTO best_scores (stage_key,user_id,score,t,got,run_id,achieved_at,listed) VALUES (?,?,?,?,?,?,?,?)').bind(STAGE, id, score, t, 3, 'r' + id, at, all[i].listed));
  }
  for (let i = 0; i < st.length; i += 500) await S.db.batch(st.slice(i, i + 500));
  assert.equal((await S.call('/v1/admin/rebuild', { method: 'POST', headers: { authorization: 'Bearer test-admin' } })).status, 200);
  all = all.filter(x => x.listed).sort((a, b) => b.score - a.score || a.t - b.t || a.at - b.at);
});
after(() => S.close());

test('top N, my rank, around me and percentile match a full sort', async () => {
  const pick = [0, 1, 2, 9, 10, 99, 100, 101, 500, 1234, all.length - 2, all.length - 1];
  for (const i of pick) {
    const me = all[i];
    const r = await S.call(`/v1/boards/${STAGE}?top=5&around=2`, { token: tokenFor(me.id), ip: '10.5.0.' + (i % 250) });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.of, all.length);
    assert.equal(r.body.me.rank, i + 1, `rank of #${i}`);
    assert.deepEqual(r.body.top.map(x => x.score), all.slice(0, 5).map(x => x.score));
    const want = all.slice(Math.max(0, i - 2), i + 3);
    assert.deepEqual(r.body.around.map(x => [x.rank, x.score, x.t]), want.map((x, k) => [Math.max(0, i - 2) + k + 1, x.score, x.t]), `around #${i}`);
    assert.equal(r.body.pct, Math.max(1, Math.ceil((i + 1) / all.length * 100)));
  }
});

test('unlisted players are not counted', async () => {
  const hidden = await S.db.prepare('SELECT user_id FROM best_scores WHERE listed=0 LIMIT 1').first();
  const r = await S.call(`/v1/boards/${STAGE}`, { token: tokenFor(hidden.user_id) });
  assert.equal(r.body.me.pending, true); assert.equal(r.body.me.rank, null);
});

test('a rank query reads few rows: plan uses the board index', async () => {
  const plan = await S.db.prepare("EXPLAIN QUERY PLAN SELECT count(*) FROM best_scores WHERE stage_key=? AND listed=1 AND score>=? AND score<? AND (score>? OR (score=? AND (t<? OR (t=? AND achieved_at<?))))").bind(STAGE, 500, 510, 505, 505, 7, 7, 1).all();
  assert.ok(plan.results.some(r => /best_board/.test(r.detail)), JSON.stringify(plan.results));
});
