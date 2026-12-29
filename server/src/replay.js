// Re-runs a clear from its input log with the game's own physics. The physics is a fixed 1/240 s step with no
// randomness or clock, so the same inputs on the same map always give the same result.
import { TT } from './shared/game.js';
export const DT = 1 / 240;
export const MAX_TICKS = 240 * 600; // 10 minutes of game time
export const MAX_CHANGES = 6000;

/** inputs: {v:1, ticks, d:[[tick, dir], ...]} with ticks ascending, dir in -1/0/1; returns problems as a string */
export function checkInputs(inp) {
  if (!inp || typeof inp !== 'object' || inp.v !== 1) return 'inputs_format';
  if (!Number.isInteger(inp.ticks) || inp.ticks < 1 || inp.ticks > MAX_TICKS) return 'inputs_ticks';
  if (!Array.isArray(inp.d) || inp.d.length > MAX_CHANGES) return 'inputs_changes';
  let last = -1;
  for (const c of inp.d) {
    if (!Array.isArray(c) || c.length !== 2 || !Number.isInteger(c[0]) || c[0] <= last || c[0] >= inp.ticks || ![-1, 0, 1].includes(c[1])) return 'inputs_entry';
    last = c[0];
  }
  return null;
}

/** def = {rows, dir, par}; returns {win, got, ticks, t, dead} */
export function replay(def, inp) {
  const st = TT.load({ m: def.rows, dir: def.dir, bot: def.par });
  let di = 0, dir = 0, tick = 0;
  const ch = inp.d, limit = Math.min(inp.ticks + 1, MAX_TICKS);
  while (st.play && tick < limit) {
    while (di < ch.length && ch[di][0] === tick) { dir = ch[di][1]; di++; }
    TT.step(st, DT, dir);
    tick++;
  }
  return { win: !!st.win, dead: !!st.dead, got: st.got, ticks: tick, t: st.t };
}
