// Save data lives in this device's localStorage: three save slots plus device-wide
// preferences (sound, last used slot). Old saves are upgraded in place, never thrown away.

import { GAME_KEY, START_MONEY, LAND_START, CROPS, WORKERS, landSize, maxWorkerLevel } from './data.js';

export const SLOT_COUNT = 3;
export const SAVE_VERSION = 1;
let prefix = `${GAME_KEY}.`;
const slotKey = n => `${prefix}slot.${n}`;
const prefsKey = () => `${prefix}prefs`;

// Tests use separate keys so they never touch real saves.
export function useTestStorage() { prefix = `${GAME_KEY}.test.`; }

export function defaultSave() {
  return {
    v: SAVE_VERSION,
    money: START_MONEY,
    level: 1,
    cols: LAND_START.cols,
    rows: LAND_START.rows,
    cells: new Array(LAND_START.cols * LAND_START.rows).fill(null),
    workers: [], // { id, t: type, lv, x, y } — x, y in cells
    nextId: 1,
    seed: Math.floor(Math.random() * 1e9) + 1,
    stats: { planted: 0, harvests: 0, merges: 0, golds: 0, earned: 0, food: 0, playSec: 0 },
    rate: 0, // recent money per second while playing (for 꺼 둔 동안)
    rest: { plant: false }, // 쉬기: planters (and robots' planting) paused by the player
    codex: { read: [] }, // 도감 pages whose quiz was answered (crop steps)
    hints: {}, // first-time tips already shown
    created: Date.now(),
    lastSeen: Date.now(), // for 꺼 둔 동안 rewards
    updatedAt: 0,
  };
}

const num = (v, lo, hi, d) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d);
const int = (v, lo, hi, d) => Math.floor(num(v, lo, hi, d));

function cleanCell(c) {
  if (!c || typeof c !== 'object') return null;
  if (c.s === -1) return { s: -1, g: num(c.g, 0, 0.999, 0), w: c.w ? 1 : 0 };
  if (Number.isInteger(c.s) && c.s >= 0 && c.s < CROPS.length) return { s: c.s };
  return null;
}

// Drops anything broken so a damaged save can still be played.
export function sanitize(raw) {
  const d = defaultSave();
  if (!raw || typeof raw !== 'object') return d;
  const s = { ...d, ...raw };
  s.level = int(raw.level, 1, 100000, 1);
  s.money = num(raw.money, 0, 1e300, START_MONEY);
  // the land always matches the level: a smaller old land grows, cells keep their places
  const want = landSize(s.level);
  const oc = int(raw.cols, 1, 100, LAND_START.cols), or = int(raw.rows, 1, 100, LAND_START.rows);
  const old = Array.isArray(raw.cells) ? raw.cells : [];
  s.cols = want.cols;
  s.rows = want.rows;
  s.cells = new Array(s.cols * s.rows).fill(null);
  for (let y = 0; y < Math.min(or, s.rows); y++) for (let x = 0; x < Math.min(oc, s.cols); x++) s.cells[y * s.cols + x] = cleanCell(old[y * oc + x]);
  const maxLv = maxWorkerLevel(s.level);
  s.workers = (Array.isArray(raw.workers) ? raw.workers : [])
    .filter(w => w && WORKERS[w.t])
    .map((w, k) => ({ id: int(w.id, 1, 1e9, k + 1), t: w.t, lv: int(w.lv, 1, maxLv, 1), x: num(w.x, 0, s.cols, s.cols / 2), y: num(w.y, 0, s.rows, s.rows / 2) }));
  const ids = new Set();
  for (const w of s.workers) { while (ids.has(w.id)) w.id++; ids.add(w.id); }
  s.nextId = Math.max(int(raw.nextId, 1, 1e9, 1), ...s.workers.map(w => w.id + 1), 1);
  s.seed = int(raw.seed, 1, 1e9, d.seed);
  s.stats = Object.fromEntries(Object.keys(d.stats).map(k => [k, num(raw.stats?.[k], 0, 1e300, 0)]));
  s.rate = num(raw.rate, 0, 1e300, 0);
  s.rest = { plant: !!raw.rest?.plant };
  const read = Array.isArray(raw.codex?.read) ? raw.codex.read : [];
  s.codex = { read: [...new Set(read.filter(k => Number.isInteger(k) && k >= 0 && k < CROPS.length))] };
  s.hints = raw.hints && typeof raw.hints === 'object' ? { ...raw.hints } : {};
  s.created = num(raw.created, 0, 1e15, Date.now());
  s.lastSeen = num(raw.lastSeen, 0, 1e15, Date.now());
  s.v = SAVE_VERSION;
  return s;
}

export function loadSlot(n) {
  try {
    const raw = localStorage.getItem(slotKey(n));
    if (!raw) return null;
    return sanitize(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function writeSlot(n, save) {
  try {
    save.updatedAt = Date.now();
    localStorage.setItem(slotKey(n), JSON.stringify(save));
  } catch { /* storage full or private mode: keep playing */ }
}

export function deleteSlot(n) {
  try { localStorage.removeItem(slotKey(n)); } catch { /* ignore */ }
}

export const listSlots = () => Array.from({ length: SLOT_COUNT }, (_, i) => loadSlot(i + 1));

export const defaultPrefs = () => ({ sound: true, music: true, lastSlot: 1 });

export function loadPrefs() {
  try {
    return { ...defaultPrefs(), ...(JSON.parse(localStorage.getItem(prefsKey())) || {}) };
  } catch {
    return defaultPrefs();
  }
}

export function writePrefs(p) {
  try { localStorage.setItem(prefsKey(), JSON.stringify(p)); } catch { /* ignore */ }
}
