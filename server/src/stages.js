// Stage keys, reference maps and par times, all taken from the game's own code (src/shared/game.js).
import { TT, generate, GEN_VER_ID, GAME_MAP_HASH } from './shared/game.js';
import REF from './shared/ref_hashes.js';
import { HttpError, sha256hex, kstDate } from './util.js';

export const STAR_PT = 100, SPEED_MAX = 1000;
export const MAX_STAGE = 100000;
export const BUILD_AHEAD = 30;
const HAND = TT.LV.length; // 30 hand-made stages, then generated ones

/** s31 -> {kind:'s', n:31}; d20261229 -> {kind:'d', ymd:20261229} */
export function parseKey(key) {
  if (typeof key !== 'string') return null;
  let m = /^s([1-9]\d{0,5})$/.exec(key);
  if (m) { const n = +m[1]; return n <= MAX_STAGE ? { kind: 's', n } : null; }
  m = /^d(20\d{2})(\d{2})(\d{2})$/.exec(key);
  if (m) {
    const y = +m[1], mo = +m[2], d = +m[3], dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
    return { kind: 'd', ymd: y * 10000 + mo * 100 + d };
  }
  return null;
}

// same rule as the game: days since 2026-01-01, then DAILY[day % 12]; the server uses the KST date
export function dailySlot(ymd) {
  const y = Math.floor(ymd / 10000), mo = Math.floor(ymd / 100) % 100, d = ymd % 100;
  const day = Math.round((Date.UTC(y, mo - 1, d) - Date.UTC(2026, 0, 1)) / 86400000);
  const L = TT.DAILY.length;
  return ((day % L) + L) % L;
}
export const dailyKey = ms => 'd' + kstDate(ms);

export async function mapHash(rows) {
  if (GAME_MAP_HASH) { const h = GAME_MAP_HASH(rows); if (typeof h === 'string') return h; }
  return (await sha256hex(rows.join('\n'))).slice(0, 16);
}

/** build the definition from game code; slow for generated stages (about 0.5 to 3 s) */
export async function buildDef(key) {
  const k = parseKey(key);
  if (!k) throw new HttpError(404, 'unknown_stage');
  let def, kind, n;
  if (k.kind === 's') {
    n = k.n;
    if (n <= HAND) { def = TT.LV[n - 1]; kind = 'hand'; }
    else { def = generate(n); kind = 'gen'; if (!def) throw new HttpError(503, 'stage_not_ready'); }
  } else { n = dailySlot(k.ymd); def = TT.DAILY[n]; kind = 'daily'; }
  const st = TT.load(def);
  const stars = st.stars.length;
  const h = await mapHash(def.m);
  // the game thread checked these hashes on WebKit, Chromium and node; a server map that differs must never be stored
  const ref = String(REF.genVer) === GEN_VER_ID ? (kind === 'gen' ? REF.stages[String(n)] : kind === 'daily' ? REF.daily[n] : null) : null;
  if (ref && ref !== h) throw new HttpError(500, 'generator_mismatch', { key, want: ref, got: h });
  return {
    key, kind, n, gen_version: kind === 'gen' ? GEN_VER_ID : 'fixed', map_hash: h,
    par: def.bot, stars, max_score: stars * STAR_PT + SPEED_MAX, dir: def.dir || 1, rows: def.m,
  };
}

const memo = new Map();
/** read from D1, building and storing it the first time */
export async function getDef(env, key) {
  const hit = memo.get(key); if (hit) return hit;
  let row = await env.DB.prepare('SELECT * FROM stage_defs WHERE key=?').bind(key).first();
  if (row) row.rows = JSON.parse(row.rows);
  else {
    // building a generated stage costs up to ~3 s of CPU, so only stages near the frontier are built on request
    const k = parseKey(key);
    if (k && k.kind === 's' && k.n > HAND) {
      const top = await env.DB.prepare("SELECT max(n) AS n FROM stage_defs WHERE kind='gen'").first();
      if (k.n > Math.max(HAND, top.n || 0) + BUILD_AHEAD) throw new HttpError(409, 'stage_not_ready');
    }
    row = await buildDef(key);
    await env.DB.prepare('INSERT OR IGNORE INTO stage_defs (key,kind,n,gen_version,map_hash,par,stars,max_score,dir,rows,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
      .bind(row.key, row.kind, row.n, row.gen_version, row.map_hash, row.par, row.stars, row.max_score, row.dir, JSON.stringify(row.rows), Date.now()).run();
  }
  if (memo.size > 500) memo.clear();
  memo.set(key, row);
  return row;
}
export function publicDef(d) {
  return { key: d.key, mapHash: d.map_hash, par: d.par, stars: d.stars, max: d.max_score, genVersion: d.gen_version };
}
