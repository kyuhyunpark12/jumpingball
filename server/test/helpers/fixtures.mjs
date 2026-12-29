// Clearing input logs for a few stages, solved once and cached in test/.cache.
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { buildDef } from '../../src/stages.js';
import { solve } from './solve.mjs';
import { SOURCE } from '../../src/shared/game.js';
const dir = new URL('../.cache/', import.meta.url);
export async function fixture(key) {
  mkdirSync(dir, { recursive: true });
  const f = new URL(`${key}-${SOURCE.sha256.slice(0, 8)}.json`, dir);
  if (existsSync(f)) return JSON.parse(readFileSync(f, 'utf8'));
  const def = await buildDef(key);
  // some maps (daily slot 3) need a wider search than the default; the date decides which daily map a run gets
  const sol = solve({ m: def.rows, dir: def.dir, bot: def.par }) || solve({ m: def.rows, dir: def.dir, bot: def.par }, 1000);
  if (!sol) throw new Error('bot could not clear ' + key);
  const out = { key, mapHash: def.map_hash, par: def.par, stars: def.stars, ...sol };
  writeFileSync(f, JSON.stringify(out));
  return out;
}
