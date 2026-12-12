// A bot that plays like an ordinary kid: one tap or drag every ACT_SEC seconds, levels up
// as soon as it can, buys workers when they are cheap next to the level-up, and otherwise
// merges, harvests, plants and waters by hand. The balance tool times it per farm level.

import { Farm } from './farm.js';
import { defaultSave } from './save.js';
import { CODEX } from './codex.js';
import { levelCost, maxWorkerLevel, WORKER_KEYS, WORKERS, SEED_COST } from './data.js';

export const ACT_SEC = 1.4; // a kid's tap / drag pace
export const READ_SEC = 40; // a kid reading one 도감 page and answering its quiz (no taps meanwhile)
export const HIRE_SHARE = 0.6; // buys a worker when it costs at most this much of the next level-up

export class Bot {
  constructor(farm, { actSec = ACT_SEC } = {}) {
    this.f = farm;
    this.actSec = actSec;
    this.t = 0;
    this.actions = 0;
    this.tally = {};
  }

  step(dt) {
    if (this.reading > 0) { this.reading -= dt; return; }
    this.t += dt;
    while (this.t >= this.actSec) {
      this.t -= this.actSec;
      const what = this.act();
      this.tally[what] = (this.tally[what] || 0) + 1;
      this.actions++;
    }
  }

  act() {
    const f = this.f, s = f.save;
    if (s.money >= levelCost(s.level)) { f.levelUp(); return 'levelUp'; }
    const page = f.codexUnread()[0];
    if (page !== undefined) {
      f.answerCodex(page, CODEX[page].quiz.answer, CODEX[page].quiz.answer);
      this.reading = READ_SEC;
      return 'codex';
    }
    if (this.hire()) return 'hire';
    if (this.mergeWorkers()) return 'workerMerge';
    if (f.featureReady('harvestAll') && this.count(i => f.isCrop(i) && f.cell(i).s >= f.cap) >= 2) { f.useFeature('harvestAll'); return 'harvestAll'; }
    if (f.featureReady('mergeAll') && f.anyPair()) { f.useFeature('mergeAll'); return 'mergeAll'; }
    if (f.featureReady('plantAll') && s.money >= SEED_COST * 3 && this.count(i => f.isEmpty(i)) >= 3) { f.useFeature('plantAll'); return 'plantAll'; }
    if (f.featureReady('waterAll') && this.count(i => f.isSeed(i) && !f.cell(i).w) >= 3) { f.useFeature('waterAll'); return 'waterAll'; }
    return this.byHand();
  }

  count(ok) {
    let n = 0;
    for (let i = 0; i < this.f.save.cells.length; i++) if (ok(i)) n++;
    return n;
  }

  hire() {
    const f = this.f;
    if (!f.canHire()) return false;
    const budget = Math.min(f.save.money, levelCost(f.level) * HIRE_SHARE);
    // the kind it has fewest of (newer kinds first when tied)
    const kinds = WORKER_KEYS.filter(k => f.workerUnlocked(k)).sort((a, b) => f.owned(a) - f.owned(b) || WORKERS[b].unlock - WORKERS[a].unlock);
    for (const k of kinds) if (f.workerPrice(k) <= budget) return !!f.hire(k);
    return false;
  }

  mergeWorkers() {
    const f = this.f, ws = f.save.workers, max = maxWorkerLevel(f.level);
    for (let a = 0; a < ws.length; a++) for (let b = a + 1; b < ws.length; b++) {
      if (ws[a].t === ws[b].t && ws[a].lv === ws[b].lv && ws[a].lv < max) return f.mergeWorkers(ws[a].id, ws[b].id) === 'merge';
    }
    return false;
  }

  byHand() {
    const f = this.f, cells = f.save.cells, cap = f.cap;
    // a finished crop (cannot merge any more) is harvested right away
    for (let i = 0; i < cells.length; i++) if (f.isCrop(i) && cells[i].s >= cap) { f.harvest(i); return 'harvest'; }
    // then merge the biggest pair (the exciting one, and it brings money soonest)
    const first = new Map();
    let pair = null;
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      if (!c || c.s < 0 || c.s >= cap) continue;
      if (first.has(c.s)) { if (!pair || c.s > pair[2]) pair = [first.get(c.s), i, c.s]; } else first.set(c.s, i);
    }
    if (pair) { f.move(pair[0], pair[1]); return 'merge'; }
    if (f.save.money >= SEED_COST) for (let i = 0; i < cells.length; i++) if (f.isEmpty(i)) { f.plant(i); return 'plant'; }
    for (let i = 0; i < cells.length; i++) if (f.isSeed(i) && !cells[i].w) { f.water(i); return 'water'; }
    if (f.stuck() || s0(f)) {
      // stuck with one of each: sell the smallest to make room
      let low = -1;
      for (let i = 0; i < cells.length; i++) if (f.isCrop(i) && (low < 0 || cells[i].s < cells[low].s)) low = i;
      if (low >= 0) { f.harvest(low); return 'sell'; }
    }
    return 'wait';
  }
}

// Broke with empty land and nothing growing: sell a crop to buy seeds again.
const s0 = f => f.save.money < SEED_COST && !f.save.cells.some(c => c && c.s < 0);

// Plays from a fresh farm (or a given save) and records when each level was reached.
// onLevel(level, sec, save) is called at each level-up (for snapshots).
export function runBot({ save = null, untilLevel = 150, maxSec = 8 * 3600, dt = 0.25, actSec = ACT_SEC, onLevel = null } = {}) {
  const s = save || defaultSave();
  if (!save) s.seed = 12345;
  const f = new Farm(s);
  const bot = new Bot(f, { actSec });
  const reached = { [s.level]: 0 };
  let t = 0;
  while (t < maxSec && s.level < untilLevel) {
    f.update(dt);
    bot.step(dt);
    t += dt;
    for (const e of f.events) if (e.type === 'levelUp') { reached[e.level] = t; onLevel?.(e.level, t, s); }
    f.events.length = 0;
  }
  return { reached, sec: t, save: s, farm: f, actions: bot.actions, tally: bot.tally };
}

// Plays `sec` seconds from a copy of a save; returns the money earned (for offline checks).
export function earnedPlaying(save, sec, dt = 0.25) {
  const s = JSON.parse(JSON.stringify(save));
  const before = s.stats.earned;
  const r = runBot({ save: s, untilLevel: Infinity, maxSec: sec, dt });
  return s.stats.earned - before + Math.max(0, r.farm.landValue() - new Farm(JSON.parse(JSON.stringify(save))).landValue());
}

export function earnedOffline(save, awaySec) {
  const s = JSON.parse(JSON.stringify(save));
  return new Farm(s).runOffline(awaySec).earned;
}
