// Rate limits. On Cloudflare these use the Workers Rate Limiting bindings named in wrangler.toml;
// without a binding (unit tests) a per-isolate fixed window does the same job.
import { HttpError } from './util.js';
const windows = new Map();
function memLimit(name, key, limit, periodS) {
  const w = Math.floor(Date.now() / (periodS * 1000)), k = name + '|' + key + '|' + w;
  const n = (windows.get(k) || 0) + 1; windows.set(k, n);
  if (windows.size > 50000) windows.clear();
  return n <= limit;
}
export const LIMITS = {
  RL_SESSION: { limit: 10, period: 60 },  // per IP
  RL_START: { limit: 20, period: 60 },    // per user
  RL_EVENTS: { limit: 30, period: 60 },   // per user
  RL_READ: { limit: 120, period: 60 },    // per user, board and stage reads
};
export async function limit(env, name, key) {
  const b = env[name];
  let ok;
  if (b && typeof b.limit === 'function') ok = (await b.limit({ key })).success;
  else ok = memLimit(name, key, LIMITS[name].limit, LIMITS[name].period);
  if (!ok) throw new HttpError(429, 'rate_limited', { retryAfter: LIMITS[name].period });
}
