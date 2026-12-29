// 점핑볼 server: per-stage boards on D1, play events to BigQuery through a Queue.
import { HttpError, json, readJson, now, kstDate } from './util.js';
import { session, readToken, getUser } from './auth.js';
import { limit } from './limits.js';
import { getDef, publicDef, parseKey, dailyKey, buildDef } from './stages.js';
import { startRun, finishRun, RUN_MAX_AGE_MS } from './runs.js';
import { boardFor, rebuildHist } from './boards.js';
import { dailyProgress } from './progress.js';
import { ingest, consume, purgeDeleted, EVENTS_MAX_BYTES } from './events.js';
import { PHYS_VERSION, GEN_VER_ID, SOURCE } from './shared/game.js';
import { safeEqual } from './util.js';

function origins(env) {
  if (env.ALLOWED_ORIGINS) return env.ALLOWED_ORIGINS.split(',').map(s => s.trim()).filter(Boolean);
  const a = env.APP_NAME;
  return a ? [`https://${a}.apps.tossmini.com`, `https://${a}.private-apps.tossmini.com`] : [];
}
function cors(env, req) {
  const o = req.headers.get('origin');
  if (!o) return {};
  if (!origins(env).includes(o)) throw new HttpError(403, 'origin_not_allowed');
  return { 'access-control-allow-origin': o, vary: 'origin', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS', 'access-control-max-age': '86400' };
}
const ip = req => req.headers.get('cf-connecting-ip') || 'local';

async function authed(env, req, rl) {
  const id = await readToken(env, req);
  if (rl) await limit(env, rl, id);
  return getUser(env, id);
}

async function route(req, env, ctx) {
  const url = new URL(req.url), p = url.pathname, m = req.method;
  const at = now();
  if (p === '/v1/health') return json({ ok: true, physVersion: PHYS_VERSION, genVersion: GEN_VER_ID });

  if (p === '/v1/session' && m === 'POST') {
    await limit(env, 'RL_SESSION', ip(req));
    const body = await readJson(req, 4096);
    const { user, token } = await session(env, body, at);
    return json({ token, nick: user.nick, listed: user.status === 'ok', serverTime: at, dailyKey: dailyKey(at), physVersion: PHYS_VERSION, genVersion: GEN_VER_ID });
  }

  let mm;
  if ((mm = /^\/v1\/stages\/([a-z0-9]+)$/.exec(p)) && m === 'GET') {
    await authed(env, req, 'RL_READ');
    if (!parseKey(mm[1])) throw new HttpError(404, 'unknown_stage');
    return json(publicDef(await getDef(env, mm[1])));
  }
  if (p === '/v1/runs' && m === 'POST') {
    const user = await authed(env, req, 'RL_START');
    return json(await startRun(env, user, await readJson(req, 2048), at));
  }
  if ((mm = /^\/v1\/runs\/([A-Za-z0-9_-]+)\/finish$/.exec(p)) && m === 'POST') {
    const user = await authed(env, req, null);
    return json(await finishRun(env, user, mm[1], await readJson(req, 40 * 1024), at));
  }
  if ((mm = /^\/v1\/boards\/([a-z0-9]+)$/.exec(p)) && m === 'GET') {
    const user = await authed(env, req, 'RL_READ');
    if (!parseKey(mm[1])) throw new HttpError(404, 'unknown_stage');
    const q = k => { const v = url.searchParams.get(k); return v == null ? undefined : Math.max(0, Math.min(10, parseInt(v, 10) || 0)); };
    return json(await boardFor(env, mm[1], user.id, { top: q('top'), around: q('around') }));
  }
  if (p === '/v1/daily-progress' && m === 'GET') {
    const user = await authed(env, req, 'RL_READ');
    const top = Math.max(1, Math.min(50, parseInt(url.searchParams.get('top') || '20', 10) || 20));
    return json(await dailyProgress(env, user.id, at, top));
  }
  if (p === '/v1/events' && m === 'POST') {
    const user = await authed(env, req, 'RL_EVENTS');
    const body = await readJson(req, EVENTS_MAX_BYTES);
    const meta = { appVersion: typeof body.appVersion === 'string' ? body.appVersion.slice(0, 20) : null, os: typeof body.os === 'string' ? body.os.slice(0, 20) : null };
    return json(await ingest(env, user, body, meta, at), 202);
  }
  if (p === '/v1/me' && m === 'GET') {
    const user = await authed(env, req, 'RL_READ');
    const bests = (await env.DB.prepare('SELECT stage_key AS stage, score, t, got, listed FROM best_scores WHERE user_id=? ORDER BY stage_key').bind(user.id).all()).results;
    return json({ nick: user.nick, listed: user.status === 'ok', total: user.total, bests });
  }
  if (p === '/v1/me' && m === 'DELETE') {
    const user = await authed(env, req, null);
    await deleteUser(env, user.id, at);
    return json({ deleted: true, events: 'BigQuery rows are removed by the next daily job' });
  }
  if (p.startsWith('/v1/admin/')) return admin(req, env, p, m);
  throw new HttpError(404, 'not_found');
}

export async function deleteUser(env, id, at = Date.now()) {
  const bests = (await env.DB.prepare('SELECT stage_key, score, listed FROM best_scores WHERE user_id=?').bind(id).all()).results;
  const keys = (await env.DB.prepare('SELECT inputs_key FROM runs WHERE user_id=? AND inputs_key IS NOT NULL').bind(id).all()).results.map(r => r.inputs_key);
  const st = bests.filter(b => b.listed).map(b => env.DB.prepare('UPDATE score_hist SET n=max(0,n-1) WHERE stage_key=? AND bucket=?').bind(b.stage_key, Math.floor(b.score / 10)));
  st.push(env.DB.prepare('DELETE FROM best_scores WHERE user_id=?').bind(id));
  st.push(env.DB.prepare('DELETE FROM daily_progress WHERE user_id=?').bind(id));
  st.push(env.DB.prepare('DELETE FROM runs WHERE user_id=?').bind(id));
  st.push(env.DB.prepare('DELETE FROM users WHERE id=?').bind(id));
  st.push(env.DB.prepare('INSERT OR REPLACE INTO deletions (user_id, requested_at) VALUES (?,?)').bind(id, at));
  await env.DB.batch(st);
  if (env.INPUTS && keys.length) await env.INPUTS.delete(keys);
}

// manual review (step 7 of the anti-cheat plan): ban or unban a user, see held runs, rebuild counts
async function admin(req, env, p, m) {
  const h = req.headers.get('authorization') || '';
  if (!env.ADMIN_TOKEN || !safeEqual(h, 'Bearer ' + env.ADMIN_TOKEN)) throw new HttpError(404, 'not_found');
  if (p === '/v1/admin/held' && m === 'GET') {
    return json((await env.DB.prepare("SELECT id,user_id,stage_key,t,got,score,status,reason,finished_at FROM runs WHERE status IN ('pending','rejected') ORDER BY finished_at DESC LIMIT 200").all()).results);
  }
  if (p === '/v1/admin/ban' && m === 'POST') {
    const { userId, ban } = await readJson(req, 1024);
    const u = await env.DB.prepare('SELECT id,status FROM users WHERE id=?').bind(userId).first();
    if (!u) throw new HttpError(404, 'unknown_user');
    await env.DB.batch([
      env.DB.prepare('UPDATE users SET status=? WHERE id=?').bind(ban === false ? 'ok' : 'banned', userId),
      env.DB.prepare('UPDATE best_scores SET listed=? WHERE user_id=?').bind(ban === false ? 1 : 0, userId),
      env.DB.prepare('UPDATE daily_progress SET listed=? WHERE user_id=?').bind(ban === false ? 1 : 0, userId),
    ]);
    await rebuildHist(env);
    return json({ ok: true });
  }
  if (p === '/v1/admin/rebuild' && m === 'POST') { await rebuildHist(env); return json({ ok: true }); }
  throw new HttpError(404, 'not_found');
}

// every 15 minutes: build the next generated stages ahead of players. Daily at 03:17 KST: clean-up.
export async function scheduled(event, env, ctx) {
  if (event.cron === '17 18 * * *') {
    const cut = Date.now() - 30 * 24 * 3600 * 1000;
    // input logs stay while they back someone's current best; other old runs go
    const old = (await env.DB.prepare('SELECT r.id, r.inputs_key FROM runs r LEFT JOIN best_scores b ON b.run_id=r.id WHERE r.started_at<? AND b.run_id IS NULL LIMIT 5000').bind(cut).all()).results;
    const ks = old.map(r => r.inputs_key).filter(Boolean);
    if (env.INPUTS && ks.length) for (let i = 0; i < ks.length; i += 1000) await env.INPUTS.delete(ks.slice(i, i + 1000));
    for (let i = 0; i < old.length; i += 50) await env.DB.batch(old.slice(i, i + 50).map(r => env.DB.prepare('DELETE FROM runs WHERE id=?').bind(r.id)));
    await rebuildHist(env);
    try { await purgeDeleted(env); } catch (e) { console.error('bq purge', String(e).slice(0, 200)); }
    return;
  }
  const r = await env.DB.prepare("SELECT max(CAST(substr(stage_key,2) AS INTEGER)) AS top FROM runs WHERE stage_key LIKE 's%' AND started_at>?").bind(Date.now() - 7 * 86400000).first();
  const have = await env.DB.prepare("SELECT max(n) AS n FROM stage_defs WHERE kind='gen'").first();
  const want = Math.max(50, (r.top || 0) + 20);
  const t0 = Date.now();
  for (let n = Math.max(31, (have.n || 30) + 1); n <= want && Date.now() - t0 < 20000; n++) await getDef(env, 's' + n);
  await getDef(env, dailyKey(Date.now() + 3600 * 1000));
}

export default {
  async fetch(req, env, ctx) {
    let ch = {};
    try {
      ch = cors(env, req);
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: ch });
      const r = await route(req, env, ctx);
      for (const [k, v] of Object.entries(ch)) r.headers.set(k, v);
      return r;
    } catch (e) {
      if (e instanceof HttpError) {
        const h = { ...ch }; if (e.status === 429) h['retry-after'] = String(e.extra.retryAfter || 60);
        return json({ error: e.code, ...e.extra }, e.status, h);
      }
      console.error('unhandled', e && e.stack || e);
      return json({ error: 'server_error' }, 500, ch);
    }
  },
  queue: consume,
  scheduled,
};
