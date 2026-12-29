// Builds every stage listed in src/shared/ref_hashes.js on this machine and compares hashes with the game's reference.
// usage: node scripts/check-hashes.mjs [from] [to]
import REF from '../src/shared/ref_hashes.js';
import { generate, TT, GEN_VER_ID } from '../src/shared/game.js';
const from = +(process.argv[2] || 31), to = +(process.argv[3] || 200);
if (String(REF.genVer) !== GEN_VER_ID) { console.error('reference is for version', REF.genVer, 'but the vendored generator is', GEN_VER_ID); process.exit(1); }
let ok = 0, bad = [];
for (let n = from; n <= to; n++) { const want = REF.stages[n]; if (!want) continue; const d = generate(n); const h = d && TT.mapHash(d.m); if (h === want) ok++; else bad.push([n, want, h]); }
TT.DAILY.forEach((d, i) => { if (TT.mapHash(d.m) === REF.daily[i]) ok++; else bad.push(['daily' + i, REF.daily[i], TT.mapHash(d.m)]); });
console.log(JSON.stringify({ genVersion: GEN_VER_ID, ok, bad }));
process.exit(bad.length ? 1 : 0);
