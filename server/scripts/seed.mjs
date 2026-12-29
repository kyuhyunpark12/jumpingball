// Prints SQL that fills stage_defs for stages FROM..TO and all 12 daily maps, built on this machine
// so the Worker doesn't spend CPU on them. usage: node scripts/seed.mjs 1 200 > seed.sql
//   then: npx wrangler d1 execute jumpingball --remote --file seed.sql
import { buildDef, dailySlot } from '../src/stages.js';
const from = +(process.argv[2] || 1), to = +(process.argv[3] || 100);
const q = v => v == null ? 'NULL' : typeof v === 'number' ? String(v) : "'" + String(v).replace(/'/g, "''") + "'";
const out = [];
const at = Date.now();
const add = d => out.push(`INSERT OR REPLACE INTO stage_defs (key,kind,n,gen_version,map_hash,par,stars,max_score,dir,rows,created_at) VALUES (${[d.key, d.kind, d.n, d.gen_version, d.map_hash, d.par, d.stars, d.max_score, d.dir, JSON.stringify(d.rows), at].map(q).join(',')});`);
for (let n = from; n <= to; n++) { add(await buildDef('s' + n)); if (n % 10 === 0) console.error('built', n); }
// daily keys are dates; seed the next 31 days (the cron also builds tomorrow's)
for (let i = 0; i < 31; i++) {
  const d = new Date(at + 9 * 3600e3 + i * 86400e3);
  const key = 'd' + (d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate());
  add(await buildDef(key));
}
console.log(out.join('\n'));
