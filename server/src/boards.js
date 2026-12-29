// Per-stage boards. Order: higher score, then shorter time, then whoever got it first.
import { bucketOf } from './score.js';

const topCache = new Map(); // stage -> {at, rows}
export const TOP_TTL_MS = 30_000;
export function dropTop(stage) { topCache.delete(stage); }

export async function top(env, stage, n = 3) {
  const c = topCache.get(stage);
  if (c && Date.now() - c.at < TOP_TTL_MS && c.rows.length >= Math.min(n, c.max)) return c.rows.slice(0, n);
  const max = Math.max(n, 10);
  const rows = (await env.DB.prepare(
    'SELECT b.user_id, u.nick, b.score, b.t FROM best_scores b JOIN users u ON u.id=b.user_id WHERE b.stage_key=? AND b.listed=1 ORDER BY b.score DESC, b.t ASC, b.achieved_at ASC LIMIT ?'
  ).bind(stage, max).all()).results.map((r, i) => ({ rank: i + 1, nick: r.nick, score: r.score, t: r.t, uid: r.user_id }));
  topCache.set(stage, { at: Date.now(), rows, max });
  if (topCache.size > 2000) topCache.clear();
  return rows.slice(0, n);
}

export async function count(env, stage) {
  const r = await env.DB.prepare('SELECT coalesce(sum(n),0) AS n FROM score_hist WHERE stage_key=?').bind(stage).first();
  return r.n;
}

// rank from the bucket counts plus a look inside my own 10-point bucket: a few hundred rows at most
export async function rankOf(env, stage, me) {
  const b = bucketOf(me.score);
  const [above, inside] = await env.DB.batch([
    env.DB.prepare('SELECT coalesce(sum(n),0) AS n FROM score_hist WHERE stage_key=? AND bucket>?').bind(stage, b),
    env.DB.prepare(
      'SELECT count(*) AS n FROM best_scores WHERE stage_key=? AND listed=1 AND score>=? AND score<? AND (score>? OR (score=? AND (t<? OR (t=? AND achieved_at<?))))'
    ).bind(stage, b * 10, b * 10 + 10, me.score, me.score, me.t, me.t, me.achieved_at),
  ]);
  return above.results[0].n + inside.results[0].n + 1;
}

export async function around(env, stage, me, k = 2) {
  const better = '(score>?1 OR (score=?1 AND (t<?2 OR (t=?2 AND achieved_at<?3))))';
  const worse = '(score<?1 OR (score=?1 AND (t>?2 OR (t=?2 AND achieved_at>?3))))';
  const q = (cond, order) => env.DB.prepare(
    `SELECT b.user_id, u.nick, b.score, b.t FROM best_scores b JOIN users u ON u.id=b.user_id WHERE b.stage_key=?4 AND b.listed=1 AND ${cond} ORDER BY ${order} LIMIT ?5`
  ).bind(me.score, me.t, me.achieved_at, stage, k);
  const [up, down] = await env.DB.batch([
    q(better, 'score ASC, t DESC, achieved_at DESC'),
    q(worse, 'score DESC, t ASC, achieved_at ASC'),
  ]);
  return { up: up.results.reverse().map(r => ({ nick: r.nick, score: r.score, t: r.t })), down: down.results.map(r => ({ nick: r.nick, score: r.score, t: r.t })) };
}

/** what the result screen and GET /v1/boards show */
export async function boardFor(env, stage, userId, opt = {}) {
  const nTop = Math.min(10, Math.max(0, opt.top ?? 3)), nAround = Math.min(5, Math.max(0, opt.around ?? 2));
  const [t, of] = await Promise.all([top(env, stage, nTop), count(env, stage)]);
  const mine = await env.DB.prepare('SELECT score,t,achieved_at,listed FROM best_scores WHERE stage_key=? AND user_id=?').bind(stage, userId).first();
  const out = { stage, top: t.map(r => ({ rank: r.rank, nick: r.nick, score: r.score, t: r.t, me: r.uid === userId })), of, asOf: Date.now() };
  if (mine) {
    if (mine.listed) {
      const rank = await rankOf(env, stage, mine);
      const a = nAround ? await around(env, stage, mine, nAround) : { up: [], down: [] };
      out.me = { rank, score: mine.score, t: mine.t };
      out.pct = of ? Math.max(1, Math.ceil(rank / of * 100)) : null;
      out.around = [
        ...a.up.map((r, i) => ({ rank: rank - a.up.length + i, ...r })),
        { rank, score: mine.score, t: mine.t, me: true },
        ...a.down.map((r, i) => ({ rank: rank + 1 + i, ...r })),
      ];
      // rows that tie exactly share an order by time of record; ranks next to me are counted from mine
    } else out.me = { rank: null, score: mine.score, t: mine.t, pending: true };
  }
  return out;
}

// nightly: rebuild bucket counts from the best scores, in case two writes ever raced
export async function rebuildHist(env) {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM score_hist'),
    env.DB.prepare('INSERT INTO score_hist (stage_key,bucket,n) SELECT stage_key, score/10, count(*) FROM best_scores WHERE listed=1 GROUP BY stage_key, score/10'),
  ]);
}
