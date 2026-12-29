// Who is playing: the game sends the Toss game-user hash once, we check it with Toss over mTLS,
// keep only an HMAC of it, and hand back our own signed token for the next 24 hours.
import { HttpError, bad, hmac, b64url, b64urlDecode, safeEqual, randomId, hex } from './util.js';

export const TOKEN_TTL_MS = 24 * 3600 * 1000;
const TOSS_VERIFY_URL = 'https://apps-in-toss-api.toss.im/api-partner/v1/apps-in-toss/users/anon-key/verify';

export async function makeToken(env, userId, at = Date.now()) {
  const body = b64url(new TextEncoder().encode(JSON.stringify({ u: userId, exp: at + TOKEN_TTL_MS, v: 1 })));
  return body + '.' + b64url(await hmac(env.TOKEN_SECRET, body));
}
export async function readToken(env, req) {
  const h = req.headers.get('authorization') || '';
  const m = /^Bearer ([A-Za-z0-9_-]{10,400})\.([A-Za-z0-9_-]{20,100})$/.exec(h);
  if (!m) throw new HttpError(401, 'no_token');
  const sig = b64url(await hmac(env.TOKEN_SECRET, m[1]));
  if (!safeEqual(sig, m[2])) throw new HttpError(401, 'bad_token');
  let p; try { p = JSON.parse(new TextDecoder().decode(b64urlDecode(m[1]))); } catch { throw new HttpError(401, 'bad_token'); }
  if (!p.u || !(p.exp > Date.now())) throw new HttpError(401, 'token_expired');
  return p.u;
}

/** returns 'ok' | 'invalid' | 'unavailable' */
export async function verifyWithToss(env, hash) {
  const mode = env.TOSS_VERIFY || 'live';
  // the stub accepts any hash, so it only runs where LOCAL_DEV is set (tests, wrangler dev); a deploy with it set refuses logins
  if (mode === 'stub' && env.LOCAL_DEV !== '1') return 'unavailable';
  if (mode === 'stub') return hash.startsWith('bad') ? 'invalid' : (env.TOSS_STUB_DOWN && hash.startsWith(env.TOSS_STUB_DOWN)) ? 'unavailable' : 'ok';
  if (mode === 'off') return 'unavailable';
  if (!env.TOSS_MTLS) return 'unavailable';
  try {
    const r = await env.TOSS_MTLS.fetch(TOSS_VERIFY_URL, { method: 'POST', headers: { 'x-anon-key': hash, 'content-type': 'application/json' }, body: '{}' });
    if (r.status === 401 || r.status === 400) return 'invalid';
    if (!r.ok) return 'unavailable';
    // the docs say success or 401; a body that says otherwise is treated as invalid
    const txt = await r.text();
    if (/"resultType"\s*:\s*"FAIL"/.test(txt)) return 'invalid';
    return 'ok';
  } catch { return 'unavailable'; }
}

const COLORS = ['파란', '빨간', '노란', '초록', '보라', '하얀', '주황', '분홍', '하늘', '까만'];
export function nickFor(id) {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619); }
  h >>>= 0;
  return COLORS[h % COLORS.length] + '공' + String(1000 + (Math.floor(h / 10) % 9000));
}

export async function session(env, body, at = Date.now()) {
  const hash = body.hash;
  if (typeof hash !== 'string' || !/^[A-Za-z0-9+/=_-]{8,256}$/.test(hash)) throw bad('bad_hash');
  const key = hex(await hmac(env.HASH_SECRET, hash));
  let user = await env.DB.prepare('SELECT id,nick,status,total FROM users WHERE hash_hmac=?').bind(key).first();
  if (user && user.status === 'banned') throw new HttpError(403, 'banned');
  if (!user || user.status === 'pending') {
    const v = await verifyWithToss(env, hash);
    if (v === 'invalid') throw new HttpError(401, 'toss_rejected');
    const status = v === 'ok' ? 'ok' : 'pending';
    if (!user) {
      const id = randomId('u', 9);
      user = { id, nick: nickFor(id), status, total: 0 };
      await env.DB.prepare('INSERT INTO users (id,hash_hmac,nick,status,created_at,verified_at,last_seen) VALUES (?,?,?,?,?,?,?) ON CONFLICT(hash_hmac) DO NOTHING')
        .bind(id, key, user.nick, status, at, status === 'ok' ? at : null, at).run();
      user = await env.DB.prepare('SELECT id,nick,status,total FROM users WHERE hash_hmac=?').bind(key).first();
    } else if (status === 'ok') {
      await env.DB.batch([
        env.DB.prepare("UPDATE users SET status='ok', verified_at=? WHERE id=?").bind(at, user.id),
      ]);
      user.status = 'ok';
      await relist(env, user.id);
    }
  }
  await env.DB.prepare('UPDATE users SET last_seen=? WHERE id=?').bind(at, user.id).run();
  return { user, token: await makeToken(env, user.id, at) };
}

// a user whose Toss check just passed: their best scores join the boards (runs held for other reasons stay out)
export async function relist(env, userId) {
  const rows = (await env.DB.prepare("SELECT b.stage_key, b.score FROM best_scores b JOIN runs r ON r.id=b.run_id WHERE b.user_id=? AND b.listed=0 AND r.status='ok'").bind(userId).all()).results;
  if (!rows.length) return;
  const st = [];
  for (const r of rows) {
    st.push(env.DB.prepare('UPDATE best_scores SET listed=1 WHERE stage_key=? AND user_id=?').bind(r.stage_key, userId));
    st.push(env.DB.prepare('INSERT INTO score_hist (stage_key,bucket,n) VALUES (?,?,1) ON CONFLICT(stage_key,bucket) DO UPDATE SET n=n+1').bind(r.stage_key, Math.floor(r.score / 10)));
  }
  st.push(env.DB.prepare("UPDATE users SET total=(SELECT coalesce(sum(score),0) FROM best_scores WHERE user_id=? AND listed=1 AND stage_key LIKE 's%') WHERE id=?").bind(userId, userId));
  await env.DB.batch(st);
}

export async function getUser(env, id) {
  const u = await env.DB.prepare('SELECT id,nick,status,total FROM users WHERE id=?').bind(id).first();
  if (!u) throw new HttpError(401, 'unknown_user');
  if (u.status === 'banned') throw new HttpError(403, 'banned');
  return u;
}
