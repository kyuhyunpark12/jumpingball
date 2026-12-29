export class HttpError extends Error {
  constructor(status, code, extra) { super(code); this.status = status; this.code = code; this.extra = extra || {}; }
}
export const bad = (code, extra) => new HttpError(400, code, extra);

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...headers } });
}

const te = new TextEncoder();
export function b64url(bytes) {
  let s = ''; const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function b64urlDecode(s) {
  s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '=';
  const bin = atob(s); const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
export const hex = buf => [...new Uint8Array(buf)].map(x => x.toString(16).padStart(2, '0')).join('');

const keyCache = new Map();
async function hmacKey(secret) {
  let k = keyCache.get(secret);
  if (!k) { k = await crypto.subtle.importKey('raw', te.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']); keyCache.set(secret, k); }
  return k;
}
export async function hmac(secret, msg) { return new Uint8Array(await crypto.subtle.sign('HMAC', await hmacKey(secret), te.encode(msg))); }
export async function sha256hex(msg) { return hex(await crypto.subtle.digest('SHA-256', te.encode(msg))); }

// constant-time compare of two strings
export function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export function randomId(prefix, bytes = 12) {
  const b = crypto.getRandomValues(new Uint8Array(bytes));
  return prefix + b64url(b);
}

export async function readJson(req, maxBytes) {
  const len = +(req.headers.get('content-length') || 0);
  if (len > maxBytes) throw new HttpError(413, 'too_large', { max: maxBytes });
  const buf = await req.arrayBuffer();
  if (buf.byteLength > maxBytes) throw new HttpError(413, 'too_large', { max: maxBytes });
  if (!buf.byteLength) return {};
  try { return JSON.parse(new TextDecoder().decode(buf)); } catch { throw bad('bad_json'); }
}

export const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
export const isNum = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
export const now = () => Date.now();

// KST calendar date as yyyymmdd, the daily stage key the server hands out
export function kstDate(ms) {
  const d = new Date(ms + 9 * 3600 * 1000);
  return d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
}
