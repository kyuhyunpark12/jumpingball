// One attempt at a stage: started on the server clock, finished with the time and stars, scored here.
import { HttpError, bad, randomId, isInt, isNum } from './util.js';
import { getDef, parseKey, dailyKey } from './stages.js';
import { scoreOf, bucketOf, clockOk, TOO_FAST } from './score.js';
import { progressStmt } from './progress.js';
import { checkInputs, replay } from './replay.js';
import { rankOf, boardFor, dropTop } from './boards.js';

export const RUN_MAX_AGE_MS = 7 * 24 * 3600 * 1000; // a clear saved offline can still be sent for a week
export const REPLAY_TOP = 100, SAMPLE_RATE = 0.05, INPUTS_MAX_BYTES = 32 * 1024;
const DAILY_GRACE_MS = 10 * 60 * 1000;

export async function startRun(env, user, body, at = Date.now()) {
  const stage = body.stage;
  const k = parseKey(stage);
  if (!k) throw bad('bad_stage');
  if (k.kind === 'd') {
    // only today's daily stage (KST), plus a few minutes after midnight for a run started just before
    if (stage !== dailyKey(at) && stage !== dailyKey(at - DAILY_GRACE_MS)) throw new HttpError(409, 'daily_closed', { dailyKey: dailyKey(at) });
  }
  const def = await getDef(env, stage);
  // generated stages: the phone's generator version must be the server's (5 now); fixed maps don't depend on it
  const gv = body.genVersion ?? body.gv;
  if (def.kind === 'gen' && String(gv) !== def.gen_version) throw new HttpError(409, 'gen_version', { genVersion: def.gen_version });
  const mh = body.mapHash ?? body.mh;
  if (mh !== def.map_hash) throw new HttpError(409, 'map_mismatch', { mapHash: def.map_hash, genVersion: def.gen_version });
  const id = randomId('r', 12);
  await env.DB.prepare('INSERT INTO runs (id,user_id,stage_key,map_hash,started_at,app_version) VALUES (?,?,?,?,?,?)')
    .bind(id, user.id, stage, def.map_hash, at, typeof body.appVersion === 'string' ? body.appVersion.slice(0, 20) : null).run();
  return { runId: id, startedAt: at };
}

async function close(env, run, fields) {
  const resp = JSON.stringify(fields.resp);
  await env.DB.prepare('UPDATE runs SET finished_at=?, result=?, t=?, got=?, deaths=?, score=?, status=?, reason=?, verified=?, inputs_key=?, resp=? WHERE id=? AND status=\'open\'')
    .bind(fields.at, fields.result, fields.t ?? null, fields.got ?? null, fields.deaths ?? null, fields.score ?? null, fields.status, fields.reason ?? null, fields.verified ? 1 : 0, fields.inputsKey ?? null, resp, run.id).run();
  return fields.resp;
}

export async function finishRun(env, user, runId, body, at = Date.now(), rnd = Math.random) {
  if (typeof runId !== 'string' || !/^r[A-Za-z0-9_-]{8,40}$/.test(runId)) throw new HttpError(404, 'unknown_run');
  const run = await env.DB.prepare('SELECT * FROM runs WHERE id=?').bind(runId).first();
  if (!run || run.user_id !== user.id) throw new HttpError(404, 'unknown_run');
  if (run.status !== 'open') {
    // the same finish sent twice (a lost reply, an offline resend) gets the first answer; nothing is counted twice
    if (run.resp) return { ...JSON.parse(run.resp), repeat: true };
    throw new HttpError(409, 'already_finished');
  }
  if (at - run.started_at > RUN_MAX_AGE_MS) throw new HttpError(410, 'run_expired');

  const result = body.result;
  if (!['clear', 'fail', 'quit'].includes(result)) throw bad('bad_result');
  const deaths = isInt(body.deaths, 0, 100000) ? body.deaths : 0;
  if (result !== 'clear') return close(env, run, { at, result, deaths, status: 'closed', resp: { status: 'closed' } });

  const def = await getDef(env, run.stage_key);
  const { t, got } = body;
  if (!isNum(t, 0.05, 600)) throw bad('bad_t');
  if (!isInt(got, 0, def.stars)) throw bad('bad_got', { stars: def.stars });
  const reject = (reason, extra) => close(env, run, { at, result, t, got, deaths, status: 'rejected', reason, resp: { status: 'rejected', reason, ...extra } });

  if (run.map_hash !== def.map_hash) return reject('map_changed');
  if (!clockOk(at - run.started_at, t)) return reject('clock');

  let inputs = body.inputs ?? null;
  if (inputs !== null) {
    if (JSON.stringify(inputs).length > INPUTS_MAX_BYTES) return reject('inputs_too_large');
    const problem = checkInputs(inputs);
    if (problem) return reject(problem);
  }

  let sc = scoreOf(def.par, t, got);
  const prev = await env.DB.prepare('SELECT score,t,achieved_at,listed FROM best_scores WHERE stage_key=? AND user_id=?').bind(run.stage_key, user.id).first();
  const improves = !prev || sc.total > prev.score || (sc.total === prev.score && t < prev.t);
  const tooFast = t < def.par * TOO_FAST;

  let verified = false, tt = t, status = 'ok', reason = null, inputsKey = null;
  if (improves || tooFast) {
    const provisional = await rankOf(env, run.stage_key, { score: sc.total, t, achieved_at: at });
    const daily = run.stage_key[0] === 'd';
    const rate = env.REPLAY_SAMPLE != null && env.REPLAY_SAMPLE !== '' ? +env.REPLAY_SAMPLE : SAMPLE_RATE;
    const must = tooFast || provisional <= REPLAY_TOP || rnd() < rate;
    if (must) {
      if (!inputs) { status = 'pending'; reason = 'needs_inputs'; }
      else {
        const r = replay(def, inputs);
        if (!r.win) return reject('replay_no_clear');
        if (r.got !== got) return reject('replay_stars', { got: r.got });
        if (r.ticks !== inputs.ticks || Math.abs(r.t - t) > 0.011) return reject('replay_time', { t: +r.t.toFixed(2) });
        verified = true; tt = +r.t.toFixed(2);
        sc = scoreOf(def.par, tt, r.got);
        if ((provisional <= REPLAY_TOP || daily) && env.INPUTS) {
          inputsKey = `inputs/${run.stage_key}/${run.id}.json`;
          await env.INPUTS.put(inputsKey, JSON.stringify({ user: user.id, stage: run.stage_key, mapHash: def.map_hash, t: tt, got, inputs }), { customMetadata: { user: user.id } });
        }
      }
    }
    if (tooFast && !verified && status === 'ok') { status = 'pending'; reason = 'too_fast'; }
  }

  let improved = false;
  if (improves && status === 'ok') {
    const listed = user.status === 'ok' ? 1 : 0;
    const st = [
      env.DB.prepare(`INSERT INTO best_scores (stage_key,user_id,score,t,got,run_id,achieved_at,listed,verified) VALUES (?,?,?,?,?,?,?,?,?)
        ON CONFLICT(stage_key,user_id) DO UPDATE SET score=excluded.score,t=excluded.t,got=excluded.got,run_id=excluded.run_id,achieved_at=excluded.achieved_at,listed=excluded.listed,verified=excluded.verified
        WHERE excluded.score>best_scores.score OR (excluded.score=best_scores.score AND excluded.t<best_scores.t)`)
        .bind(run.stage_key, user.id, sc.total, tt, got, run.id, at, listed, verified ? 1 : 0),
    ];
    if (prev && prev.listed) st.push(env.DB.prepare('UPDATE score_hist SET n=max(0,n-1) WHERE stage_key=? AND bucket=?').bind(run.stage_key, bucketOf(prev.score)));
    if (listed) st.push(env.DB.prepare('INSERT INTO score_hist (stage_key,bucket,n) VALUES (?,?,1) ON CONFLICT(stage_key,bucket) DO UPDATE SET n=n+1').bind(run.stage_key, bucketOf(sc.total)));
    if (listed && run.stage_key[0] === 's') st.push(env.DB.prepare("UPDATE users SET total=(SELECT coalesce(sum(score),0) FROM best_scores WHERE user_id=? AND listed=1 AND stage_key LIKE 's%') WHERE id=?").bind(user.id, user.id));
    await env.DB.batch(st);
    improved = true;
    dropTop(run.stage_key);
  }

  // today's progress board counts every accepted clear, best or not
  if (status === 'ok') { const ps = progressStmt(env, user.id, run.stage_key, tt, at, user.status === 'ok'); if (ps) await ps.run(); }

  const board = await boardFor(env, run.stage_key, user.id, { top: 3, around: 2 });
  const u = await env.DB.prepare('SELECT total FROM users WHERE id=?').bind(user.id).first();
  const resp = {
    status, reason: reason || undefined, verified,
    score: sc.total, starPts: sc.starPts, bonus: sc.bonus, t: tt,
    best: board.me ? board.me.score : null, improved,
    rank: board.me ? board.me.rank : null, of: board.of, pct: board.pct ?? null,
    top: board.top, around: board.around || [], total: u.total,
    listed: user.status === 'ok',
  };
  return close(env, run, { at, result, t: tt, got, deaths, score: sc.total, status, reason, verified, inputsKey, resp });
}
