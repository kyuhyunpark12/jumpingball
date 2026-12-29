// Test-only bot that finds a clearing input log for a map, using the game's own physics.
// Beam search over held left / none / right in 24-tick chunks (same idea as the game's genSolve), recording inputs.
import { TT } from '../../src/shared/game.js';
const DT = 1 / 240, HOLD = 24;
const cl = s => Object.assign({}, s, { m: s.m.map(r => r.slice()), stars: s.stars.map(x => Object.assign({}, x)), brk: Object.assign({}, s.brk), spr: Object.assign({}, s.spr), ev: [] });

export function solve(def, beamW = 300) {
  let beam = [{ s: TT.load(def), acts: [] }];
  for (let depth = 0; depth < 600; depth++) {
    const nx = [];
    for (const b of beam) for (const a of [-1, 0, 1]) {
      const s = cl(b.s); let n = 0;
      for (; n < HOLD && s.play; n++) TT.step(s, DT, a);
      if (s.dead) continue;
      const acts = b.acts.concat([[a, n]]);
      if (s.win) { if (s.got === s.stars.length) return toLog(acts, s); continue; }
      nx.push({ s, acts });
    }
    const seen = new Map();
    for (const o of nx) { const s = o.s; let gone = 0; for (const r of s.m) for (const c of r) if (c === '.') gone++; const k = [s.got, Math.round(s.x * 3), Math.round(s.y * 2), Math.round(s.vx / 2), Math.sign(s.vy), s.dash, gone].join('|'); if (!seen.has(k)) seen.set(k, o); }
    const arr = [...seen.values()].map(o => { const s = o.s; let d = 99; for (const t of s.stars) if (!t.got) d = Math.min(d, Math.abs(t.x - s.x) + Math.abs(t.y - s.y) * 1.4); if (d === 99 && s.goal) d = Math.abs(s.goal.x - s.x) + Math.abs(s.goal.y - s.y) * 1.4; return { o, sc: s.got * 40 - d * 2 }; });
    arr.sort((a, b) => b.sc - a.sc);
    beam = arr.slice(0, beamW).map(x => x.o);
    if (!beam.length) return null;
  }
  return null;
}
function toLog(acts, s) {
  const d = []; let tick = 0, cur = null;
  for (const [a, n] of acts) { if (a !== cur) { d.push([tick, a]); cur = a; } tick += n; }
  return { inputs: { v: 1, ticks: tick, d }, t: +s.t.toFixed(2), got: s.got, stars: s.stars.length };
}
