// The farm rules: land, growing, merging, harvesting, workers and money. No DOM and no
// drawing here, so the bot, the tests and the game all run the same rules. The screen
// reads `events` (drained every frame) to play sounds and effects.

import {
  CROPS, GOLD_STEP, maxStep, nice, SEED_COST, GROW_SEC, WATER_SPEED, growSpeed, levelCost, sellValue,
  landSize, WORKERS, WORKER_KEYS, workerPrice, maxWorkers, maxWorkerLevel, shopWorkerLevel,
  workerSpeed, workerWorkSec, waterRadius, ROBOT_BONUS_LV, FEATURES, OFFLINE_MAX_SEC, OFFLINE_RATE, EARN_WINDOW_SEC,
  SMART_LEVEL, CODEX_REWARD, CODEX_SELL_BONUS, upkeepShare,
} from './data.js';

const SEED = -1;
const GIFT_SEEDS = 3; // seeds' worth of money given when the farm is completely empty and broke // cell.s of a growing seed; 0.. are CROPS steps

export class Farm {
  constructor(save) {
    this.save = save; // mutated in place; save.js writes it out
    this.events = [];
    this.res = new Map(); // cell index → worker id that is heading there
    this.ws = new Map(); // worker id → runtime state (task, phase, timers)
    this.rand = mulberry(save.seed || 1);
    this.paused = false;
    this.cool = {}; // feature key → seconds until the button is ready again
  }

  // ---- reading the field ------------------------------------------------------------------
  get cols() { return this.save.cols; }
  get rows() { return this.save.rows; }
  get level() { return this.save.level; }
  get cap() { return maxStep(this.save.level); }
  cell(i) { return this.save.cells[i]; }
  idx(x, y) { return x >= 0 && y >= 0 && x < this.cols && y < this.rows ? y * this.cols + x : -1; }
  xy(i) { return [i % this.cols, Math.floor(i / this.cols)]; }
  isCrop(i) { const c = this.cell(i); return !!c && c.s >= 0; }
  isSeed(i) { const c = this.cell(i); return !!c && c.s === SEED; }
  isEmpty(i) { return !this.cell(i); }
  emit(e) { this.events.push(e); }

  // ---- what the player (or the bot) does ------------------------------------------------------
  // A tap on the land: plant on empty ground, water a growing seed.
  tap(i) {
    if (i < 0) return false;
    if (this.isEmpty(i)) return this.plant(i);
    if (this.isSeed(i)) return this.water(i);
    return false;
  }

  plant(i, by = 'hand') {
    if (i < 0 || !this.isEmpty(i)) return false;
    if (this.save.money < SEED_COST) { this.emit({ type: 'noMoney', i, need: SEED_COST, by }); return false; }
    this.save.money -= SEED_COST;
    this.save.cells[i] = { s: SEED, g: 0, w: 0 };
    this.save.stats.planted++;
    this.emit({ type: 'plant', i, by });
    return true;
  }

  water(i, by = 'hand') {
    const c = this.cell(i);
    if (!c || c.s !== SEED || c.w) return false;
    c.w = 1;
    this.emit({ type: 'water', i, by });
    return true;
  }

  // Drag from one cell to another: merge the same crops, move onto empty land, or swap.
  move(from, to, by = 'hand') {
    if (from < 0 || to < 0 || from === to) return 'none';
    const a = this.cell(from), b = this.cell(to);
    if (!a) return 'none';
    if (b && a.s >= 0 && b.s === a.s) {
      if (a.s >= this.cap) {
        this.emit({ type: 'locked', i: to, step: a.s, next: a.s + 1, by });
        return 'locked';
      }
      this.save.cells[from] = null;
      this.save.cells[to] = { s: a.s + 1 };
      this.save.stats.merges++;
      this.emit({ type: 'merge', i: to, from, step: a.s + 1, by });
      if (a.s + 1 === GOLD_STEP) { this.save.stats.golds++; this.emit({ type: 'goldMade', i: to }); }
      return 'merge';
    }
    this.save.cells[to] = a;
    this.save.cells[from] = b || null;
    this.emit({ type: b ? 'swap' : 'move', i: to, from, by });
    return b ? 'swap' : 'move';
  }

  canMerge(from, to) {
    const a = this.cell(from), b = this.cell(to);
    return !!a && !!b && from !== to && a.s >= 0 && a.s === b.s;
  }

  harvest(i, by = 'hand') {
    const c = this.cell(i);
    if (!c || c.s < 0) return 0;
    this.save.cells[i] = null;
    const { net, food } = this.sell(c.s);
    this.save.stats.harvests++;
    this.emit({ type: 'harvest', i, step: c.s, value: net, food, by });
    return net;
  }

  // What a crop sells for now (farm level, plus the 도감 bonus once it is complete).
  value(step) { return sellValue(step, this.level, this.codexDone() ? CODEX_SELL_BONUS : 0); }

  // ---- 도감 ------------------------------------------------------------------------------------------
  codexOpen(step) { return step >= 0 && step < CROPS.length && this.level >= CROPS[step].unlock; }
  codexRead(step) { return this.save.codex.read.includes(step); }
  codexDone() { return this.save.codex.read.length >= CROPS.length; }
  codexUnread() { return CROPS.map((_, k) => k).filter(k => this.codexOpen(k) && !this.codexRead(k)); }

  // The page's quiz was answered: a right answer the first time marks it read and pays.
  answerCodex(step, choice, correct) {
    if (!this.codexOpen(step)) return 'locked';
    if (choice !== correct) return 'wrong';
    if (this.codexRead(step)) return 'again';
    this.save.codex.read.push(step);
    const reward = nice(levelCost(this.level) * CODEX_REWARD);
    this.earn(reward);
    this.emit({ type: 'codexRead', step, reward });
    if (this.codexDone()) this.emit({ type: 'codexDone' });
    return 'read';
  }

  // Selling a crop: the workers eat their share first (일꾼 밥값), the rest is money.
  sell(step) {
    const v = this.value(step);
    const food = Math.floor(v * upkeepShare(this.save.workers.length));
    this.earn(v - food);
    this.save.stats.food += food;
    return { net: v - food, food };
  }

  earn(v) {
    this.save.money += v;
    this.save.stats.earned += v;
  }

  levelUp() {
    const cost = levelCost(this.level);
    if (this.save.money < cost) { this.emit({ type: 'noMoney', need: cost }); return false; }
    this.save.money -= cost;
    this.save.level++;
    this.resizeLand();
    if (this.level === SMART_LEVEL && !this.save.workers.some(w => w.t === 'robot')) {
      // 스마트팜: the first robot comes free so the farm really runs itself
      this.addWorker('robot', shopWorkerLevel(this.level), true);
    }
    this.emit({ type: 'levelUp', level: this.level });
    return true;
  }

  // New land is added on the right and at the bottom; everything planted keeps its place.
  resizeLand() {
    const { cols, rows } = landSize(this.level);
    if (cols === this.cols && rows === this.rows) return;
    const old = this.save.cells, oc = this.cols, or = this.rows;
    const cells = new Array(cols * rows).fill(null);
    for (let y = 0; y < Math.min(or, rows); y++) for (let x = 0; x < Math.min(oc, cols); x++) cells[y * cols + x] = old[y * oc + x];
    this.save.cols = cols;
    this.save.rows = rows;
    this.save.cells = cells;
    // jobs point at old cell numbers: every worker starts over (carried crops are set down)
    for (const w of this.save.workers) this.releaseWorker(w.id);
    this.res.clear();
    this.emit({ type: 'land', cols, rows });
  }

  // ---- workers ----------------------------------------------------------------------------------
  workerUnlocked(type) { return this.level >= WORKERS[type].unlock; }
  owned(type) { return this.save.workers.filter(w => w.t === type).length; }
  workerPrice(type) { return workerPrice(type, this.level, this.owned(type)); }
  canHire() { return this.save.workers.length < maxWorkers(this.level); }

  hire(type) {
    if (!WORKERS[type] || !this.workerUnlocked(type)) return null;
    if (!this.canHire()) { this.emit({ type: 'full' }); return null; }
    const price = this.workerPrice(type);
    if (this.save.money < price) { this.emit({ type: 'noMoney', need: price }); return null; }
    this.save.money -= price;
    return this.addWorker(type, shopWorkerLevel(this.level));
  }

  addWorker(type, lv, free = false) {
    const w = { id: this.save.nextId++, t: type, lv, x: this.cols / 2 + (this.rand() - 0.5), y: this.rows + 0.2 };
    this.save.workers.push(w);
    this.emit({ type: 'hire', id: w.id, worker: type, free });
    return w;
  }

  worker(id) { return this.save.workers.find(w => w.id === id); }

  // Drag one worker onto another of the same kind and level: one stronger worker.
  mergeWorkers(aId, bId) {
    const a = this.worker(aId), b = this.worker(bId);
    if (!a || !b || a === b || a.t !== b.t) return 'none';
    if (a.lv !== b.lv) return 'different';
    if (b.lv >= maxWorkerLevel(this.level)) { this.emit({ type: 'workerMax', id: b.id }); return 'max'; }
    this.releaseWorker(a.id);
    this.releaseWorker(b.id);
    this.save.workers = this.save.workers.filter(w => w !== a);
    this.ws.delete(a.id);
    b.lv++;
    this.emit({ type: 'workerUp', id: b.id, lv: b.lv });
    return 'merge';
  }

  // The player picked a worker up: it drops whatever it was doing.
  releaseWorker(id) {
    const s = this.ws.get(id);
    if (!s) return;
    const w = this.worker(id);
    if (s.carry && w) {
      // put the carried crop back on the nearest empty land (or sell it if there is none)
      const i = this.nearest(w.x, w.y, j => this.isEmpty(j) && !this.res.has(j));
      if (i >= 0) this.save.cells[i] = s.carry; else this.sell(s.carry.s);
    }
    for (const [k, v] of this.res) if (v === id) this.res.delete(k);
    dropTask(s);
  }

  placeWorker(id, x, y) {
    const w = this.worker(id);
    if (!w) return;
    w.x = clamp(x, 0, this.cols);
    w.y = clamp(y, 0, this.rows);
  }

  // ---- one-tap buttons (편의 기능) ----------------------------------------------------------------
  featureOn(key) { return this.level >= FEATURES[key].unlock; }
  featureReady(key) { return this.featureOn(key) && !(this.cool[key] > 0); }

  // Press a one-tap button: does its job for the whole land, then recharges.
  useFeature(key) {
    if (!this.featureReady(key)) return -1;
    const n = this[key]();
    if (n > 0) this.cool[key] = FEATURES[key].cool;
    this.emit({ type: 'feature', key, n });
    return n;
  }

  plantAll() {
    let n = 0;
    for (let i = 0; i < this.save.cells.length; i++) if (this.isEmpty(i) && !this.res.has(i) && this.save.money >= SEED_COST && this.plant(i, 'all')) n++;
    return n;
  }
  waterAll() {
    let n = 0;
    for (let i = 0; i < this.save.cells.length; i++) if (this.water(i, 'all')) n++;
    return n;
  }
  mergeAll() {
    let n = 0, again = true;
    while (again) {
      again = false;
      const by = new Map();
      for (let i = 0; i < this.save.cells.length; i++) {
        const c = this.cell(i);
        if (!c || c.s < 0 || c.s >= this.cap || this.res.has(i)) continue;
        if (by.has(c.s)) { this.move(by.get(c.s), i, 'all'); by.delete(c.s); n++; again = true; } else by.set(c.s, i);
      }
    }
    return n;
  }
  harvestAll() {
    let n = 0;
    for (let i = 0; i < this.save.cells.length; i++) if (this.isCrop(i) && this.cell(i).s >= this.cap && !this.res.has(i)) { this.harvest(i, 'all'); n++; }
    return n;
  }

  // ---- time ---------------------------------------------------------------------------------------
  update(dt) {
    if (this.paused) return;
    for (const k in this.cool) this.cool[k] = Math.max(0, this.cool[k] - dt);
    const grow = (dt / GROW_SEC) * growSpeed(this.level);
    const cells = this.save.cells;
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      if (c && c.s === SEED) {
        c.g += grow * (c.w ? WATER_SPEED : 1);
        if (c.g >= 1) { cells[i] = { s: 0 }; this.emit({ type: 'ripe', i }); }
      }
    }
    for (const w of this.save.workers) this.updateWorker(w, dt);
    this.trackRate(dt);
    if (this.save.money < SEED_COST && cells.every(c => !c) && ![...this.ws.values()].some(s => s.carry)) {
      // nothing left at all: a gift of seeds so the farm can never get stuck
      this.save.money += SEED_COST * GIFT_SEEDS;
      this.emit({ type: 'gift', value: SEED_COST * GIFT_SEEDS });
    }
  }

  // Away from the app (see OFFLINE_* in data.js): seeds finish growing, and with workers the
  // farm pays a slice of the recent earning pace. Returns what changed for "돌아온 보상".
  runOffline(awaySec) {
    const counted = Math.min(Math.max(0, awaySec), OFFLINE_MAX_SEC);
    const grow = (counted / GROW_SEC) * growSpeed(this.level);
    let ripe = 0;
    this.save.cells.forEach((c, i) => {
      if (c && c.s === SEED && c.g + grow >= 1) { this.save.cells[i] = { s: 0 }; ripe++; } else if (c && c.s === SEED) c.g += grow;
    });
    const workers = this.save.workers.length;
    const earned = workers ? Math.floor(this.save.rate * counted * OFFLINE_RATE) : 0;
    if (earned > 0) this.earn(earned);
    return { away: awaySec, counted, earned, ripe, workers };
  }

  // Money earned per second lately (a moving average), the base for offline rewards.
  trackRate(dt) {
    const e = this.save.stats.earned;
    if (this.lastEarned === undefined) this.lastEarned = e;
    const a = Math.min(1, dt / EARN_WINDOW_SEC);
    this.save.rate = this.save.rate * (1 - a) + ((e - this.lastEarned) / Math.max(dt, 1e-6)) * a;
    this.lastEarned = e;
  }

  // ---- worker brains -------------------------------------------------------------------------------
  // A worker walks to a cell, works there for a moment, then does the job. Cells it is heading
  // to are reserved so two workers never chase the same crop. The player may change the land
  // meanwhile, so every job checks again when it is done.
  state(w) {
    let s = this.ws.get(w.id);
    if (!s) { s = { task: null, phase: 'idle', timer: this.rand() * 0.5, tx: w.x, ty: w.y, carry: null, held: false }; this.ws.set(w.id, s); }
    return s;
  }

  // ---- 쉬기: the player can send the planters to rest, to save money instead of buying seeds ----
  plantingOn() { return !this.save.rest.plant; }
  setPlanting(on) {
    this.save.rest.plant = !on;
    if (!on) {
      // planters drop what they were heading for; robots only skip planting from now on
      for (const w of this.save.workers) {
        const s = this.ws.get(w.id);
        if (s?.task?.job === 'plant') this.releaseWorker(w.id);
      }
    }
    this.emit({ type: 'rest', on: !on });
  }
  resting(w) { return w.t === 'planter' && !this.plantingOn(); }

  updateWorker(w, dt) {
    const s = this.state(w);
    if (s.held) return; // in the player's hand
    if (this.resting(w)) { if (s.task) this.releaseWorker(w.id); s.phase = 'idle'; s.timer = 0.3; return; } // 💤
    const lv = w.t === 'robot' ? w.lv + ROBOT_BONUS_LV : w.lv;
    if (s.phase === 'idle') {
      s.timer -= dt;
      if (s.timer > 0) return;
      if (!this.findTask(w, s)) {
        // nothing to do: stroll a little and look again soon
        s.phase = 'stroll';
        s.tx = clamp(w.x + (this.rand() - 0.5) * 2.5, 0.3, this.cols - 0.3);
        s.ty = clamp(w.y + (this.rand() - 0.5) * 2.5, 0.3, this.rows - 0.3);
      }
      return;
    }
    if (s.phase === 'walk' || s.phase === 'stroll') {
      const dx = s.tx - w.x, dy = s.ty - w.y, d = Math.hypot(dx, dy);
      const step = workerSpeed(lv) * dt;
      w.dir = dx < 0 ? -1 : 1;
      if (d <= step) {
        w.x = s.tx; w.y = s.ty;
        if (s.phase === 'stroll') { s.phase = 'idle'; s.timer = 0.8 + this.rand(); return; }
        s.phase = 'work';
        s.timer = workerWorkSec(lv);
      } else {
        w.x += (dx / d) * step;
        w.y += (dy / d) * step;
      }
      return;
    }
    if (s.phase === 'work') {
      s.timer -= dt;
      if (s.timer > 0) return;
      this.doJob(w, s, lv);
    }
  }

  // Which job a worker of this kind looks for, in order.
  jobsOf(type) {
    switch (type) {
      case 'planter': return ['plant'];
      case 'waterer': return ['water'];
      case 'harvester': return ['harvest'];
      case 'merger': return ['merge'];
      default: return ['merge', 'harvest', 'water', 'plant'];
    }
  }

  findTask(w, s) {
    for (const job of this.jobsOf(w.t)) {
      if (job === 'plant' && !this.plantingOn()) continue;
      const t = this.pickTarget(job, w);
      if (t) {
        s.task = { job, ...t };
        this.res.set(t.i, w.id);
        if (t.j !== undefined) this.res.set(t.j, w.id);
        this.goTo(s, t.i);
        return true;
      }
    }
    return false;
  }

  goTo(s, i) {
    const [x, y] = this.xy(i);
    s.tx = x + 0.5;
    s.ty = y + 0.62; // stand just below the middle of the cell
    s.phase = 'walk';
  }

  pickTarget(job, w) {
    const free = i => !this.res.has(i);
    if (job === 'plant') {
      if (this.save.money < SEED_COST) return null;
      const i = this.nearest(w.x, w.y, j => this.isEmpty(j) && free(j));
      return i >= 0 ? { i } : null;
    }
    if (job === 'water') {
      const i = this.nearest(w.x, w.y, j => this.isSeed(j) && !this.cell(j).w && free(j));
      return i >= 0 ? { i } : null;
    }
    if (job === 'harvest') {
      const cap = this.cap;
      let i = this.nearest(w.x, w.y, j => this.isCrop(j) && this.cell(j).s >= cap && free(j));
      if (i < 0 && this.stuck()) {
        // the land is full and nothing can merge: make room by selling the smallest crop
        let low = Infinity;
        for (let j = 0; j < this.save.cells.length; j++) if (this.isCrop(j) && free(j) && this.cell(j).s < low) { low = this.cell(j).s; i = j; }
      }
      return i >= 0 ? { i } : null;
    }
    if (job === 'merge') {
      const cap = this.cap;
      const a = this.nearest(w.x, w.y, j => this.isCrop(j) && this.cell(j).s < cap && free(j) && this.partner(j) >= 0);
      if (a < 0) return null;
      return { i: a, j: this.partner(a), step: this.cell(a).s };
    }
    return null;
  }

  // The nearest other free crop of the same step.
  partner(i) {
    const c = this.cell(i);
    const [x, y] = this.xy(i);
    return this.nearest(x + 0.5, y + 0.5, j => j !== i && !this.res.has(j) && this.isCrop(j) && this.cell(j).s === c.s);
  }

  // What every crop on the land would sell for now.
  landValue() {
    let v = 0;
    for (const c of this.save.cells) if (c && c.s >= 0) v += this.value(c.s);
    return v;
  }

  landFull() { return !this.save.cells.some(c => !c); }

  // Full of crops, nothing growing, nothing to merge: only selling something helps.
  stuck() { return this.save.cells.every(c => c && c.s >= 0) && !this.anyPair(); }

  anyPair() {
    const seen = new Set(), cap = this.cap;
    for (const c of this.save.cells) {
      if (!c || c.s < 0 || c.s >= cap) continue;
      if (seen.has(c.s)) return true;
      seen.add(c.s);
    }
    return false;
  }

  nearest(px, py, ok) {
    let best = -1, bd = Infinity;
    const n = this.save.cells.length, cols = this.cols;
    for (let i = 0; i < n; i++) {
      if (!ok(i)) continue;
      const dx = (i % cols) + 0.5 - px, dy = Math.floor(i / cols) + 0.5 - py, d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }

  doJob(w, s, lv) {
    const t = s.task;
    const done = () => { this.res.delete(t.i); if (t.j !== undefined) this.res.delete(t.j); dropTask(s); };
    if (!t) { dropTask(s); return; }
    if (t.job === 'plant') {
      this.plant(t.i, w.id);
    } else if (t.job === 'water') {
      const r = waterRadius(lv);
      const [cx, cy] = this.xy(t.i);
      for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) this.water(this.idx(x, y), w.id);
    } else if (t.job === 'harvest') {
      if (this.isCrop(t.i)) this.harvest(t.i, w.id);
    } else if (t.job === 'merge') {
      if (!s.carry) {
        // first stop: pick the crop up and carry it to its partner
        const c = this.cell(t.i);
        if (!c || c.s !== t.step || !this.isCrop(t.j) || this.cell(t.j).s !== t.step) { done(); return; }
        s.carry = c;
        this.save.cells[t.i] = null;
        this.res.delete(t.i);
        this.emit({ type: 'pick', i: t.i, by: w.id });
        this.goTo(s, t.j);
        return;
      }
      const carry = s.carry;
      s.carry = null;
      const b = this.cell(t.j);
      if (b && b.s === carry.s && carry.s < this.cap) {
        this.save.cells[t.j] = { s: carry.s + 1 };
        this.save.stats.merges++;
        this.emit({ type: 'merge', i: t.j, step: carry.s + 1, by: w.id });
        if (carry.s + 1 === GOLD_STEP) { this.save.stats.golds++; this.emit({ type: 'goldMade', i: t.j }); }
      } else {
        // the partner went away meanwhile: set the crop down somewhere (or sell it)
        const i = !b ? t.j : this.nearest(w.x, w.y, j => this.isEmpty(j) && !this.res.has(j));
        if (i >= 0) this.save.cells[i] = carry; else this.sell(carry.s);
      }
    }
    done();
  }

  carrying(id) { return this.ws.get(id)?.carry || null; }
  working(id) { return this.ws.get(id)?.phase === 'work'; }
  setHeld(id, held) {
    const w = this.worker(id);
    if (!w) return;
    if (held) this.releaseWorker(id);
    this.state(w).held = held;
  }
}

function dropTask(s) {
  s.task = null;
  s.carry = null;
  s.phase = 'idle';
  s.timer = 0.2;
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// Small seeded random numbers so the bot and tests repeat exactly.
export function mulberry(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export { SEED, CROPS, WORKER_KEYS };
