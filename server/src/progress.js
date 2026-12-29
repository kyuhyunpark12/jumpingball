// Today's progress board (Korea date): the furthest stage each player cleared today, ties broken by that stage's
// clear time (lower first), then by who got there first. Names are the server's own anonymous nicks.
import { kstDate } from './util.js';

export function stageNo(key) { const m = /^s(\d+)$/.exec(key); return m ? +m[1] : 0; }

// called after a counted clear of a numbered stage
export function progressStmt(env, userId, key, t, at, listed) {
  const n = stageNo(key);
  if (!n) return null;
  return env.DB.prepare(`INSERT INTO daily_progress (day,user_id,stage,t,at,listed) VALUES (?,?,?,?,?,?)
    ON CONFLICT(day,user_id) DO UPDATE SET stage=excluded.stage,t=excluded.t,at=excluded.at,listed=excluded.listed
    WHERE excluded.stage>daily_progress.stage OR (excluded.stage=daily_progress.stage AND excluded.t<daily_progress.t)`)
    .bind(kstDate(at), userId, n, t, at, listed ? 1 : 0);
}

export async function dailyProgress(env, userId, at, top = 20) {
  const day = kstDate(at);
  const rows = (await env.DB.prepare(`SELECT p.user_id, u.nick, p.stage, p.t FROM daily_progress p JOIN users u ON u.id=p.user_id
    WHERE p.day=? AND p.listed=1 ORDER BY p.stage DESC, p.t ASC, p.at ASC LIMIT ?`).bind(day, top).all()).results;
  const of = (await env.DB.prepare('SELECT count(*) AS n FROM daily_progress WHERE day=? AND listed=1').bind(day).first()).n;
  const out = { day, of, top: rows.map((r, i) => ({ rank: i + 1, nick: r.nick, stage: r.stage, t: r.t, me: r.user_id === userId })), asOf: at };
  const mine = await env.DB.prepare('SELECT stage,t,at,listed FROM daily_progress WHERE day=? AND user_id=?').bind(day, userId).first();
  if (mine && mine.listed) {
    const ahead = (await env.DB.prepare(`SELECT count(*) AS n FROM daily_progress WHERE day=?1 AND listed=1 AND
      (stage>?2 OR (stage=?2 AND (t<?3 OR (t=?3 AND at<?4))))`).bind(day, mine.stage, mine.t, mine.at).first()).n;
    out.me = { rank: ahead + 1, stage: mine.stage, t: mine.t };
  } else if (mine) out.me = { rank: null, stage: mine.stage, t: mine.t, pending: true };
  else out.me = null;
  return out;
}
