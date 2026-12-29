// Event ingest: Queue -> BigQuery (local stub that checks the service-account JWT like Google does).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from './helpers/harness.mjs';

let S, P;
before(async () => { S = await startServer({ sample: 0, bindings: { BQ_RETRY_DELAY_S: '1' } }); P = await S.player('hashEVENTS001'); });
after(() => S.close());
const wait = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, ms = 8000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await wait(100); } return false; }

// what TTLog keeps on the phone today
const ev = (e, ts, extra = {}) => ({ e, ts, uid: 'u_dev123', sid: 's_abc', ...extra });

test('a TTLog batch lands in BigQuery with the right columns', async () => {
  const t0 = Date.now() - 5000;
  const events = [ev('session_start', t0, { new: true }), ev('stage_start', t0 + 1, { stage: 3, coin: 4, free: true, speed: 3, try: 1 }),
    ev('stage_clear', t0 + 2, { stage: 3, t: 6.62, speed: 3, score: 1450, starPts: 700, bonus: 750, got: 7, total: 7, blue: 0, ring: 0, hid: 1, hidN: 2, deaths: 1, first: true, best: true, bestScore: true })];
  const r = await S.call('/v1/events', { method: 'POST', token: P.token, body: { batchId: 'b1', appVersion: '0.1.0', os: 'ios', events } });
  assert.equal(r.status, 202); assert.deepEqual(r.body, { accepted: 3, dropped: 0 });
  assert.ok(await until(() => S.bq.st.rows.size >= 3), 'rows reached BigQuery');
  const row = [...S.bq.st.rows.values()].find(x => x.e === 'stage_clear');
  assert.equal(row.stage, 3); assert.equal(row.os, 'ios'); assert.equal(row.app_version, '0.1.0'); assert.equal(row.sid, 's_abc');
  assert.match(row.user_id, /^u/); assert.equal(row.ts, new Date(t0 + 2).toISOString());
  const props = JSON.parse(row.props);
  assert.equal(props.score, 1450); assert.equal(props.hidN, 2); assert.equal(props.device_uid, 'u_dev123');
  assert.equal(S.bq.st.badJwt, 0); assert.ok(S.bq.st.tokens >= 1);
});

test('the same batch sent twice is stored once', async () => {
  const before = S.bq.st.rows.size;
  const events = [ev('rank_view', Date.now() - 1000, { stage: 3, rank: 2, of: 9, score: 1400, sample: false }), ev('coin_spend', Date.now() - 900, { n: 3 })];
  for (let i = 0; i < 2; i++) await S.call('/v1/events', { method: 'POST', token: P.token, body: { events } });
  await until(() => S.bq.st.rows.size >= before + 2);
  await wait(1500);
  assert.equal(S.bq.st.rows.size, before + 2);
});

test('bad events are dropped, oversize batches refused', async () => {
  const r = await S.call('/v1/events', { method: 'POST', token: P.token, body: { events: [ev('ok_one', Date.now()), { e: 'BAD NAME', ts: Date.now() }, { e: 'old', ts: 1 }, { e: 'future', ts: Date.now() + 3600e3 }, 'x'] } });
  assert.deepEqual(r.body, { accepted: 1, dropped: 4 });
  const many = Array.from({ length: 201 }, (_, i) => ev('x', Date.now() - i));
  assert.equal((await S.call('/v1/events', { method: 'POST', token: P.token, body: { events: many } })).status, 413);
  const big = [ev('x', Date.now(), { pad: 'a'.repeat(70000) })];
  assert.equal((await S.call('/v1/events', { method: 'POST', token: P.token, body: { events: big } })).status, 413);
  assert.equal((await S.call('/v1/events', { method: 'POST', body: { events: [ev('x', Date.now())] } })).status, 401);
});

test('BigQuery down: the queue retries and nothing is lost', async () => {
  const before = S.bq.st.rows.size;
  S.bq.st.failNext = 2;
  await S.call('/v1/events', { method: 'POST', token: P.token, body: { events: [ev('retry_me', Date.now() - 10)] } });
  // two failed inserts, then the third try (1 s apart here, 60 s in production) gets through
  assert.ok(await until(() => S.bq.st.rows.size >= before + 1, 30000), 'row arrived after retries');
  assert.equal(S.bq.st.failNext, 0);
});

test('events rate limit: 30 batches a minute per player', async () => {
  const q = await S.player('hashEVENTS002');
  let last; for (let i = 0; i < 31; i++) last = await S.call('/v1/events', { method: 'POST', token: q.token, body: { events: [ev('tick', Date.now() - i)] } });
  assert.equal(last.status, 429);
});

test('deleting a player queues their BigQuery rows for the daily delete', async () => {
  const q = await S.player('hashEVENTS003');
  await S.call('/v1/me', { method: 'DELETE', token: q.token });
  await S.db.prepare('UPDATE deletions SET requested_at=requested_at-?').bind(3 * 3600e3).run();
  await S.mf.getWorker().then(w => w.scheduled({ cron: '17 18 * * *' }));
  const qy = S.bq.st.queries.find(x => /DELETE FROM `p\.jumpingball\.events`/.test(x.query));
  assert.ok(qy, 'DELETE query sent');
  assert.equal(qy.queryParameters[0].parameterValue.arrayValues.length, 1);
  assert.ok((await S.db.prepare('SELECT bq_done_at FROM deletions').first()).bq_done_at);
});
