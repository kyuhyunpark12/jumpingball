import { STAR_PT, SPEED_MAX } from './stages.js';
// identical to the game's scoreOf(): 100 a star, plus up to 1000 for speed against the bot (full at par, none at 3x par)
export function scoreOf(par, t, got) {
  const starPts = got * STAR_PT;
  const bonus = par ? Math.round(SPEED_MAX * Math.max(0, Math.min(1, (par * 3 - t) / (par * 2)))) : 0;
  return { starPts, bonus, total: starPts + bonus };
}
export const bucketOf = score => Math.floor(score / 10);
// highest game speed (1.4x game time per real second) and slack for network and clock jitter
export const MAX_SPEED = 1.4, CLOCK_SLACK_S = 2;
export const clockOk = (elapsedMs, t) => elapsedMs / 1000 >= t / MAX_SPEED - CLOCK_SLACK_S;
// a time this far under par is possible only with a better route than the bot found, so it always gets replayed
export const TOO_FAST = 0.6;
