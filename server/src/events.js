// Play events from TTLog: checked, given a stable id, queued, then written to BigQuery in batches.
import { HttpError, bad, sha256hex, isNum } from './util.js';
import { insertRows, query } from './bq.js';

export const EVENTS_MAX = 200, EVENTS_MAX_BYTES = 64 * 1024;
const NAME = /^[a-z][a-z0-9_]{0,39}$/;
const DROP = new Set(['e', 'ts', 'sid', 'eid', 'uid']);

// the same event sent twice (TTLog can flush twice before it marks a batch sent) gets the same id, so BigQuery drops the copy
async function eidOf(userId, ev) {
  if (typeof ev.eid === 'string' && /^[A-Za-z0-9_.:-]{6,80}$/.test(ev.eid)) return ev.eid;
  const keys = Object.keys(ev).sort();
  return (await sha256hex(userId + '|' + JSON.stringify(ev, keys))).slice(0, 32);
}

export async function toRows(user, body, meta, at = Date.now()) {
  const evs = body.events;
  if (!Array.isArray(evs) || !evs.length) throw bad('no_events');
  if (evs.length > EVENTS_MAX) throw new HttpError(413, 'too_many_events', { max: EVENTS_MAX });
  const rows = [], dropped = [];
  for (let i = 0; i < evs.length; i++) {
    const ev = evs[i];
    if (!ev || typeof ev !== 'object' || Array.isArray(ev) || typeof ev.e !== 'string' || !NAME.test(ev.e) || !isNum(ev.ts, at - 30 * 86400000, at + 10 * 60000)) { dropped.push(i); continue; }
    const props = {};
    for (const k in ev) if (!DROP.has(k) && /^[A-Za-z][A-Za-z0-9_]{0,30}$/.test(k)) props[k] = ev[k];
    if (typeof ev.uid === 'string') props.device_uid = ev.uid.slice(0, 40);
    const stage = Number.isInteger(ev.stage) ? ev.stage : null;
    rows.push({
      eid: await eidOf(user.id, ev), user_id: user.id, sid: typeof ev.sid === 'string' ? ev.sid.slice(0, 40) : null,
      e: ev.e, ts: new Date(ev.ts).toISOString(), received_at: new Date(at).toISOString(), stage,
      app_version: meta.appVersion, os: meta.os, props: JSON.stringify(props),
    });
  }
  return { rows, dropped };
}

export async function ingest(env, user, body, meta, at) {
  const { rows, dropped } = await toRows(user, body, meta, at);
  if (rows.length) {
    if (env.EVENTS_Q) await env.EVENTS_Q.send({ rows });
    else if (env.BQ_SA_KEY) await insertRows(env, rows);
  }
  return { accepted: rows.length, dropped: dropped.length };
}

// queue consumer: one insertAll per batch of messages; a failure retries the messages, and insertId keeps resends from doubling
export async function consume(batch, env) {
  if (!env.BQ_SA_KEY) { for (const m of batch.messages) m.retry({ delaySeconds: 300 }); return; }
  const rows = [];
  for (const m of batch.messages) rows.push(...m.body.rows);
  try { await insertRows(env, rows); for (const m of batch.messages) m.ack(); }
  catch (e) { console.error('bq insert failed', String(e).slice(0, 300)); const d = +(env.BQ_RETRY_DELAY_S || 60); for (const m of batch.messages) m.retry({ delaySeconds: d }); }
}

// daily: remove deleted users' events. Rows still in the streaming buffer (about the last 90 minutes) can't be deleted
// by DML, so a request is retried until a run deletes it after the buffer flushes.
export async function purgeDeleted(env) {
  if (!env.BQ_SA_KEY) return 0;
  const due = (await env.DB.prepare('SELECT user_id FROM deletions WHERE bq_done_at IS NULL AND requested_at < ? LIMIT 500').bind(Date.now() - 2 * 3600 * 1000).all()).results;
  if (!due.length) return 0;
  const ids = due.map(r => r.user_id);
  await query(env, `DELETE FROM \`${env.BQ_PROJECT}.${env.BQ_DATASET}.${env.BQ_TABLE || 'events'}\` WHERE user_id IN UNNEST(@ids)`,
    [{ name: 'ids', parameterType: { type: 'ARRAY', arrayType: { type: 'STRING' } }, parameterValue: { arrayValues: ids.map(value => ({ value })) } }]);
  const at = Date.now();
  await env.DB.batch(ids.map(id => env.DB.prepare('UPDATE deletions SET bq_done_at=? WHERE user_id=?').bind(at, id)));
  return ids.length;
}
