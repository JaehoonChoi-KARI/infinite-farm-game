// ?autotest=1 runs data checks, rule checks, save checks, a bot run and the whole screen
// flow with touch and mouse (tap to plant and water, drag to merge, double tap to harvest,
// pinch and wheel zoom, level up, the worker shop, merging workers, the menu, "welcome
// back"), then prints a JSON report into <pre id="test-out">.
// ?shot=<scene> freezes a scene for a screenshot: title, slots, early, farm, shop, level,
// back, gold, smart, help, codex, page (&crop=N).  &lv=N picks the farm level for farm scenes.

import {
  CROPS, GOLD_STEP, maxStep, levelCost, landSize, LAND_MAX, fmt, WORKERS, WORKER_KEYS, SEED_COST, GROW_SEC,
  WATER_SPEED, sellValue, upkeepShare, UPKEEP_MAX, CODEX_REWARD, CODEX_SELL_BONUS, nice, OFFLINE_MAX_SEC, OFFLINE_RATE, FEATURES, VERSION, TIERS, unlocksAt, maxWorkers,
} from './data.js';
import { Farm } from './farm.js';
import { defaultSave, sanitize, writeSlot, loadSlot, deleteSlot } from './save.js';
import { runBot } from './bot.js';
import { CELL } from './render.js';
import { CODEX } from './codex.js';
import { MUSIC_TRACKS, JINGLE_NAMES, playMusic, playJingle, musicNow, stopMusic } from './music.js';
import { unlockAudio, audioState } from './audio.js';

const wait = ms => new Promise(r => setTimeout(r, ms));
const $ = q => document.querySelector(q);

function out(report) {
  let pre = $('#test-out');
  if (!pre) {
    pre = document.createElement('pre');
    pre.id = 'test-out';
    pre.style.cssText = 'position:fixed;left:0;top:0;max-height:100%;overflow:auto;background:#fff;color:#000;font:11px monospace;z-index:99;margin:0;padding:6px;';
    document.body.appendChild(pre);
  }
  pre.textContent = JSON.stringify(report, null, 1);
}

function check(report, name, ok, info = '') {
  if (!ok) report.errors.push(`${name}${info ? `: ${info}` : ''}`);
  report.checks++;
}

// ---- data -------------------------------------------------------------------------------------
function dataChecks(r) {
  for (let i = 1; i < CROPS.length; i++) {
    check(r, `merge pays (${CROPS[i].name})`, CROPS[i].value > 2 * CROPS[i - 1].value);
    check(r, `unlock order (${CROPS[i].name})`, CROPS[i].unlock >= CROPS[i - 1].unlock);
  }
  check(r, 'gold is 10억', CROPS[GOLD_STEP].value === 1e9);
  let prev = 0;
  for (let L = 1; L <= 400; L++) {
    const c = levelCost(L);
    if (!(c >= prev && c > 0)) { check(r, 'level cost rises', false, `L${L} ${c} < ${prev}`); break; }
    prev = c;
  }
  let pl = landSize(1);
  check(r, 'land starts 4x3', pl.cols === 4 && pl.rows === 3);
  for (let L = 2; L <= 600; L++) {
    const s = landSize(L);
    if (s.cols < pl.cols || s.rows < pl.rows || s.cols > LAND_MAX.cols || s.rows > LAND_MAX.rows) { check(r, 'land grows', false, `L${L}`); break; }
    pl = s;
  }
  check(r, 'land reaches max', landSize(600).cols === LAND_MAX.cols);
  check(r, 'fmt', fmt(12_000) === '1.2만' && fmt(350_000_000) === '3.5억' && fmt(2e12) === '2조' && fmt(9_999) === '9,999', [fmt(12_000), fmt(350_000_000), fmt(2e12)].join(' '));
  const ul = WORKER_KEYS.map(k => WORKERS[k].unlock);
  check(r, 'workers come in order', ul.every((v, i) => !i || v > ul[i - 1]));
  check(r, 'tiers', TIERS.map(t => t.name).join() === '텃밭,비닐하우스,실버농장,골드농장,스마트팜');
  check(r, 'unlock text', unlocksAt(5).some(s => s.includes('심기 일꾼')) && unlocksAt(20).some(s => s.includes('실버농장')));
  check(r, 'max step', maxStep(1) === 1 && maxStep(50) === GOLD_STEP);
}

// ---- rules -------------------------------------------------------------------------------------
function newFarm(level = 1, money = 1e6) {
  const s = defaultSave();
  s.seed = 7;
  s.money = money;
  const f = new Farm(s);
  while (f.level < level) { s.money += levelCost(f.level); f.levelUp(); }
  s.money = money;
  f.events.length = 0;
  return f;
}
const simFor = (f, sec, dt = 0.1) => { for (let t = 0; t < sec; t += dt) f.update(dt); };

function ruleChecks(r) {
  let f = newFarm(1, 1000);
  check(r, 'plant costs a seed', f.plant(0) && f.save.money === 1000 - SEED_COST && f.isSeed(0));
  check(r, 'plant needs empty land', !f.plant(0));
  f.plant(1);
  check(r, 'water', f.water(1) && f.cell(1).w === 1 && !f.water(1));
  simFor(f, GROW_SEC / WATER_SPEED + 0.3);
  check(r, 'watered seed is ripe first', f.isCrop(1) && f.isSeed(0));
  simFor(f, GROW_SEC);
  check(r, 'seed becomes 벼', f.isCrop(0) && f.cell(0).s === 0);
  check(r, 'merge 벼+벼 = 당근', f.move(0, 1) === 'merge' && f.cell(1).s === 1 && f.isEmpty(0));
  f.save.cells[2] = { s: 1 };
  check(r, 'Lv1 cannot make 토마토', f.move(2, 1) === 'locked' && f.cell(1).s === 1 && f.cell(2).s === 1);
  check(r, 'move to empty', f.move(2, 3) === 'move' && f.isEmpty(2) && f.cell(3).s === 1);
  f.save.cells[2] = { s: 0 };
  check(r, 'swap', f.move(2, 3) === 'swap' && f.cell(2).s === 1 && f.cell(3).s === 0);
  const m0 = f.save.money;
  check(r, 'harvest pays', f.harvest(2) === sellValue(1, 1) && f.save.money === m0 + sellValue(1, 1) && f.isEmpty(2));

  // level up keeps crops where they are and grows the land
  f = newFarm(2);
  f.save.cells[f.idx(3, 2)] = { s: 2 };
  f.save.money = levelCost(2);
  f.levelUp();
  check(r, 'land grew at Lv3', f.cols === 5 && f.rows === 3 && f.cell(f.idx(3, 2))?.s === 2, `${f.cols}x${f.rows}`);
  check(r, 'level up needs money', !f.levelUp());

  // workers
  f = newFarm(5);
  check(r, 'no waterer before Lv10', !f.hire('waterer'));
  const w = f.hire('planter');
  check(r, 'hire planter', !!w && f.save.workers.length === 1);
  simFor(f, 12);
  check(r, 'planter plants', f.save.cells.some(c => c), JSON.stringify(f.save.cells.filter(Boolean).length));
  check(r, 'worker limit', !f.hire('planter') && maxWorkers(5) === 1);
  // 쉬기: resting planters buy no seeds; a robot skips only planting
  f.save.cells.fill(null);
  f.setPlanting(false);
  const restMoney = f.save.money;
  simFor(f, 12);
  check(r, 'resting planter plants nothing', f.save.cells.every(c => !c) && f.save.money === restMoney && f.resting(f.save.workers[0]));
  f.setPlanting(true);
  simFor(f, 12);
  check(r, 'planter works again', f.save.cells.some(c => c));
  const g = newFarm(150);
  g.save.cells.fill(null);
  g.save.cells[0] = { s: 2 }; g.save.cells[g.save.cells.length - 1] = { s: 2 };
  g.setPlanting(false);
  simFor(g, 40);
  check(r, 'resting: robot merges but does not plant', g.save.cells.filter(Boolean).length === 1 && g.save.cells.some(c => c && c.s === 3), JSON.stringify(g.save.cells.filter(Boolean)));
  f = newFarm(20);
  f.save.cells[0] = { s: 3 };
  f.save.cells[f.save.cells.length - 1] = { s: 3 };
  f.hire('merger');
  simFor(f, 30);
  check(r, 'merger merges', f.save.cells.some(c => c && c.s === 4), JSON.stringify(f.save.cells.filter(Boolean)));
  f.save.cells.fill(null);
  f.save.cells[0] = { s: f.cap };
  f.hire('harvester');
  const before = f.save.money;
  simFor(f, 20);
  check(r, 'harvester harvests', f.isEmpty(0) && f.save.money > before);
  f.save.workers.length = 0;
  const a = f.addWorker('planter', 2), b = f.addWorker('planter', 2), c = f.addWorker('planter', 3);
  check(r, 'merge workers', f.mergeWorkers(a.id, b.id) === 'merge' && f.worker(b.id).lv === 3 && !f.worker(a.id));
  const d = f.addWorker('planter', 1);
  check(r, 'merge workers needs same level', f.mergeWorkers(d.id, c.id) === 'different' && f.save.workers.length === 3);
  check(r, 'robot free at 스마트팜', (() => { const g = newFarm(149); g.save.money = levelCost(149); g.levelUp(); return g.save.workers.some(x => x.t === 'robot'); })());

  // buttons
  f = newFarm(50);
  check(r, 'plant all', f.useFeature('plantAll') === f.save.cells.length && f.useFeature('plantAll') === -1);
  simFor(f, FEATURES.plantAll.cool + 1);
  check(r, 'button recharges', f.featureReady('plantAll'));

  // offline
  f = newFarm(10);
  f.plant(0);
  let o = f.runOffline(3 * 3600);
  check(r, 'offline: seeds grow, no money without workers', o.ripe === 1 && o.earned === 0 && o.counted === OFFLINE_MAX_SEC);
  f.hire('planter');
  f.save.rate = 1000;
  o = f.runOffline(20 * 3600);
  check(r, 'offline capped', o.earned === Math.floor(1000 * OFFLINE_MAX_SEC * OFFLINE_RATE), String(o.earned));

  // 일꾼 밥값: each worker eats a share of every harvest, up to a cap
  f = newFarm(20, 0);
  f.save.cells[0] = { s: 5 };
  f.addWorker('planter', 1); f.addWorker('waterer', 1);
  f.paused = true; // workers stand still: only the hand harvests
  const full = sellValue(5, 20), food = Math.floor(full * upkeepShare(2));
  check(r, 'workers eat a share', f.harvest(0) === full - food && f.save.money === full - food && f.save.stats.food === food && food > 0, `${full} ${food}`);
  check(r, 'upkeep has a cap', upkeepShare(1000) === UPKEEP_MAX && upkeepShare(0) === 0);

  // 도감: opens with the crop, a right answer pays once, all pages read = sell bonus
  f = newFarm(1, 0);
  check(r, 'codex has every crop', CODEX.length === CROPS.length && CODEX.every(p => p.quiz.choices[p.quiz.answer] && p.sections.length >= 3));
  check(r, 'codex locked until unlocked', !f.codexOpen(2) && f.answerCodex(2, CODEX[2].quiz.answer, CODEX[2].quiz.answer) === 'locked' && f.codexUnread().join() === '0,1');
  check(r, 'codex wrong answer', f.answerCodex(0, 1, CODEX[0].quiz.answer) === 'wrong' && f.save.money === 0);
  check(r, 'codex reward', f.answerCodex(0, 0, 0) === 'read' && f.save.money === nice(levelCost(1) * CODEX_REWARD));
  check(r, 'codex pays once', f.answerCodex(0, 0, 0) === 'again' && f.save.money === nice(levelCost(1) * CODEX_REWARD));
  f = newFarm(50, 0);
  for (let k = 0; k < CROPS.length; k++) f.answerCodex(k, CODEX[k].quiz.answer, CODEX[k].quiz.answer);
  check(r, 'codex complete: sells dearer', f.codexDone() && f.value(3) === sellValue(3, 50, CODEX_SELL_BONUS) && f.value(3) > sellValue(3, 50));

  // never stuck: broke with empty land gets seed money
  f = newFarm(1, 0);
  simFor(f, 0.2);
  check(r, 'gift when stuck', f.save.money >= SEED_COST);
}

function saveChecks(r) {
  check(r, 'sanitize junk', sanitize('x').level === 1 && sanitize(null).money > 0);
  const s = sanitize({ level: 7, money: 123, cols: 4, rows: 3, cells: [{ s: 2 }, { s: -1, g: 0.5, w: 1 }, { s: 99 }, 'bad'], workers: [{ t: 'planter', lv: 99 }, { t: 'nope' }] });
  check(r, 'old small land grows to its level', s.cols === landSize(7).cols && s.cells[0].s === 2 && s.cells[1].w === 1 && s.cells[2] === null);
  check(r, 'bad workers dropped, levels capped', s.workers.length === 1 && s.workers[0].lv === 5);
  writeSlot(3, s);
  const back = loadSlot(3);
  check(r, 'slot round trip', back && back.level === 7 && back.money === 123);
  deleteSlot(3);
  check(r, 'slot delete', !loadSlot(3));
}

// ---- UI helpers ----------------------------------------------------------------------------------
let pid = 10;
function ptr(type, target, x, y, kind = 'touch', id = pid, button = 0) {
  target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerType: kind, pointerId: id, clientX: x, clientY: y, isPrimary: true, button }));
}
async function tapAt(c, x, y, kind = 'touch') {
  const id = ++pid;
  ptr('pointerdown', c, x, y, kind, id);
  await wait(30);
  ptr('pointerup', c, x, y, kind, id);
  await wait(30);
}
async function dragAt(c, x0, y0, x1, y1, kind = 'touch', steps = 8) {
  const id = ++pid;
  ptr('pointerdown', c, x0, y0, kind, id);
  for (let k = 1; k <= steps; k++) { ptr('pointermove', c, x0 + ((x1 - x0) * k) / steps, y0 + ((y1 - y0) * k) / steps, kind, id); await wait(16); }
  ptr('pointerup', c, x1, y1, kind, id);
  await wait(40);
}
function click(el) {
  if (!el) throw new Error('nothing to click');
  el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
  el.click();
}

async function uiFlow(r, game) {
  const c = game.canvas;
  r.ui = [];
  const step = (name, ok, info) => { r.ui.push(name); check(r, `ui: ${name}`, ok, info); };
  for (const n of [1, 2, 3]) deleteSlot(n); // test slots only (useTestStorage)
  game.show('title');
  await wait(50);
  step('title', !!$('.title-screen') && $('.game-title').textContent.includes('Farm'));
  click($('[data-act="start"]'));
  await wait(50);
  step('slots', $$('.slot').length === 3);
  click($('[data-act="open:1"]'));
  await wait(120);
  const fs = game.farm, f = fs.farm, rend = fs.rend;
  step('farm opens', !!fs && !!$('.hud-top') && f.level === 1);
  step('first tip', $('.hint').textContent.includes('씨앗'));
  const at = i => rend.cellCenter(i);
  // tap to plant (touch) and with a mouse
  let [x, y] = at(0);
  await tapAt(c, x, y);
  step('tap plants (touch)', f.isSeed(0));
  [x, y] = at(1);
  await tapAt(c, x, y, 'mouse');
  step('click plants (mouse)', f.isSeed(1));
  [x, y] = at(0);
  await tapAt(c, x, y);
  step('tap waters', f.cell(0).w === 1);
  step('tip moves on', !$('.hint').textContent.includes('씨앗을 심어요'));
  f.update(GROW_SEC + 1);
  step('seeds ripen', f.isCrop(0) && f.isCrop(1));
  // drag to merge (touch)
  const [x0, y0] = at(0), [x1, y1] = at(1);
  await dragAt(c, x0, y0, x1, y1);
  step('drag merges (touch)', f.isEmpty(0) && f.cell(1)?.s === 1, JSON.stringify(f.save.cells.slice(0, 3)));
  // drag to move (mouse)
  const [x2, y2] = at(2);
  await dragAt(c, x1, y1, x2, y2, 'mouse');
  step('drag moves (mouse)', f.isEmpty(1) && f.cell(2)?.s === 1);
  // locked merge at Lv1
  f.save.cells[3] = { s: 1 };
  const [x3, y3] = at(3);
  await dragAt(c, x3, y3, x2, y2);
  step('locked merge shows a note', f.cell(3)?.s === 1 && !$('.toast').classList.contains('hidden') && $('.toast').textContent.includes('레벨'));
  // double tap to harvest
  const m0 = f.save.money;
  await tapAt(c, x2, y2);
  step('single tap does not sell', f.isCrop(2));
  await tapAt(c, x2, y2);
  step('double tap harvests', f.isEmpty(2) && f.save.money > m0);
  // zoom: wheel, pinch, buttons
  const z0 = fs.cam.z;
  c.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -300, clientX: game.view.w / 2, clientY: game.view.h / 2 }));
  step('wheel zooms', fs.cam.z > z0 || fs.cam.z === fs.cam.limits(f.cols, f.rows).max, `${z0} → ${fs.cam.z}`);
  click($('[data-act="zoomFit"]'));
  const z1 = fs.cam.z;
  const cx = game.view.w / 2, cy = game.view.h / 2;
  // fingers move together (the small first farm is already shown as big as it gets)
  ptr('pointerdown', c, cx - 140, cy, 'touch', 201);
  ptr('pointerdown', c, cx + 140, cy, 'touch', 202);
  for (let k = 1; k <= 5; k++) { ptr('pointermove', c, cx - 140 + k * 20, cy, 'touch', 201); ptr('pointermove', c, cx + 140 - k * 20, cy, 'touch', 202); await wait(16); }
  ptr('pointerup', c, cx - 40, cy, 'touch', 201);
  ptr('pointerup', c, cx + 40, cy, 'touch', 202);
  await wait(30);
  step('pinch zooms out', fs.cam.z < z1, `${z1} → ${fs.cam.z}`);
  step('pinch did not plant', f.save.cells.filter(Boolean).length <= 2);
  click($('[data-act="zoomFit"]'));
  // level up with the button
  f.save.money = levelCost(1) + 10;
  fs.refreshHud(true);
  step('level button ready', $('.btn-level').classList.contains('ready'));
  click($('[data-act="levelUp"]'));
  await wait(60);
  step('level up', f.level === 2 && !!$('.modal-level'));
  click($('.modal-level [data-m="close"]'));
  // grow to Lv5 for workers (the level-up popups come with the next frame: let them come and close)
  const levelTo = n => { while (f.level < n) { f.save.money += levelCost(f.level); f.levelUp(); } fs.update(0); fs.closeModal(); };
  levelTo(5);
  f.save.money = 1e7;
  fs.refreshHud(true);
  step('worker button shows', !$('.btn-workers').classList.contains('hidden'));
  click($('[data-act="shop"]'));
  await wait(40);
  step('shop opens', $$('.shop-row').length === WORKER_KEYS.length);
  click($('[data-m="hire:planter"]'));
  await wait(40);
  step('hire from shop', f.save.workers.length === 1);
  click($('[data-m="rest"]'));
  await wait(30);
  step('rest switch', !f.plantingOn() && $('[data-m="rest"]').classList.contains('off') && !$('.btn-workers .rest-mark').classList.contains('hidden'));
  click($('[data-m="rest"]'));
  await wait(30);
  step('work switch', f.plantingOn() && !$('[data-m="rest"]').classList.contains('off'));
  click($('.modal-shop [data-m="close"]'));
  // two workers: drag one onto the other
  levelTo(9);
  f.save.money = 1e9;
  f.hire('planter');
  f.update(0.05);
  const [wa, wb] = f.save.workers;
  wa.lv = wb.lv = 1;
  f.placeWorker(wa.id, 0.5, f.rows - 0.3);
  f.placeWorker(wb.id, f.cols - 0.5, f.rows - 0.3);
  f.setHeld(wa.id, true); f.setHeld(wb.id, true); // stand still for the test
  f.setHeld(wa.id, false); f.setHeld(wb.id, false);
  f.paused = true;
  const [ax, ay] = fs.cam.toScreen(wa.x * CELL, wa.y * CELL - CELL * 0.4);
  const [bx, by] = fs.cam.toScreen(wb.x * CELL, wb.y * CELL - CELL * 0.4);
  await dragAt(c, ax, ay, bx, by);
  step('drag merges workers', f.save.workers.length === 1 && f.save.workers[0].lv === 2, JSON.stringify(f.save.workers));
  f.paused = false;
  // a one-tap button
  levelTo(8);
  fs.refreshHud(true);
  f.save.cells.fill(null);
  click($('[data-act="feat:plantAll"]'));
  step('모두 심기 button', f.save.cells.every(x => x) && $('[data-act="feat:plantAll"]').classList.contains('cooling') === false || f.save.cells.every(x => x));
  // 도감: open, a locked card, a page, a wrong then a right answer
  click($('[data-act="codex"]'));
  await wait(30);
  step('codex opens', $$('.codex-card').length === CROPS.length && $$('.codex-card.locked').length === CROPS.filter(c => c.unlock > f.level).length);
  const mBefore = f.save.money;
  click($('[data-m="page:3"]'));
  await wait(30);
  step('codex page', !!$('.modal-page') && $('.page-body').textContent.includes('옥수수 수염'));
  const wrong = CODEX[3].quiz.answer === 0 ? 1 : 0;
  click($(`[data-m="quiz:3,${wrong}"]`));
  step('quiz wrong', $('.quiz-result').textContent.includes('다시') && !f.codexRead(3));
  click($(`[data-m="quiz:3,${CODEX[3].quiz.answer}"]`));
  step('quiz right pays', f.codexRead(3) && f.save.money > mBefore && $('.quiz-result').textContent.includes('정답'));
  click($('[data-m="codexList"]'));
  step('codex shows read', $('[data-m="page:3"]').classList.contains('done'));
  fs.closeModal();
  // menu: sound, help, back to title
  click($('[data-act="menu"]'));
  await wait(30);
  step('menu pauses', !!$('.modal-menu') && fs.modal.pause);
  click($('[data-m="help"]'));
  step('help', !!$('.modal-help'));
  fs.closeModal();
  click($('[data-act="menu"]'));
  const lv = f.level;
  click($('[data-m="title"]'));
  await wait(60);
  step('back to title', !!$('.title-screen') && !game.farm);
  click($('[data-act="start"]'));
  await wait(40);
  step('slot shows the farm', $$('.slot.used').length >= 1 && $('.slot.used').textContent.includes(`Lv ${lv}`));
  // welcome back: away two hours with workers
  const s = loadSlot(1);
  s.lastSeen = Date.now() - 2 * 3600 * 1000;
  s.rate = 500;
  writeSlot(1, s);
  click($('[data-act="open:1"]'));
  await wait(80);
  step('welcome back popup', !!$('.modal-back') && game.farm.lastOffline?.earned === Math.floor(500 * OFFLINE_MAX_SEC * OFFLINE_RATE), JSON.stringify(game.farm.lastOffline));
  game.farm.closeModal();
  // delete needs two taps
  game.exitToTitle();
  click($('[data-act="start"]'));
  await wait(30);
  click($('[data-act="del:1"]'));
  step('delete asks first', $$('.slot.used').length === 1);
  click($('[data-act="del:1"]'));
  step('delete', $$('.slot.used').length === 0);
  click($('[data-act="back"]'));
}
const $$ = q => [...document.querySelectorAll(q)];

// ---- screenshots --------------------------------------------------------------------------------
async function shot(game, params) {
  const scene = params.get('shot');
  const lv = +(params.get('lv') || (scene === 'gold' ? 60 : scene === 'smart' ? 151 : scene === 'early' ? 1 : 22));
  if (scene === 'title') { game.show('title'); return; }
  if (scene === 'slots') {
    const r = runBot({ untilLevel: 23 });
    writeSlot(1, r.save);
    const r2 = runBot({ untilLevel: 6 });
    writeSlot(2, r2.save);
    deleteSlot(3);
    game.show('slots');
    return;
  }
  let save;
  if (lv <= 1) {
    save = defaultSave();
    save.cells[0] = { s: 0 }; save.cells[1] = { s: 0 }; save.cells[5] = { s: -1, g: 0.5, w: 1 }; save.cells[6] = { s: -1, g: 0.1, w: 0 }; save.cells[10] = { s: 1 };
  } else save = runBot({ untilLevel: lv }).save;
  save.lastSeen = Date.now();
  if (lv > 1) save.hints = { plant: 1, water: 1, merge: 1, harvest: 1, level: 1, worker: 1, workerMerge: 1 };
  if (scene === 'back') { save.lastSeen = Date.now() - 3 * 3600 * 1000; save.rate = Math.max(save.rate, 100); }
  writeSlot(1, save);
  game.openSlot(1);
  const fs = game.farm;
  await wait(400);
  if (scene === 'shop') { if (params.get('rest')) fs.farm.setPlanting(false); fs.openShop(); }
  if (scene === 'level') { fs.farm.save.money += levelCost(fs.farm.level); fs.farm.levelUp(); }
  if (scene === 'help') fs.openHelp();
  if (scene === 'codex') { fs.farm.save.codex.read = [0, 1, 2]; fs.openCodex(); }
  if (scene === 'page') fs.openPage(+(params.get('crop') || 3));
  if (scene === 'zoom') fs.cam.zoomAt(game.view.w / 2, game.view.h / 2, 2.2, fs.farm.cols, fs.farm.rows);
}

export async function run({ game, view, params }) {
  if (params.has('shot')) {
    await shot(game, params);
    document.title = 'ready';
    return;
  }
  const report = { version: VERSION, view: `${view.w}x${view.h}`, checks: 0, errors: [] };
  const t0 = performance.now();
  try { dataChecks(report); } catch (e) { report.errors.push(`data: ${e.stack}`); }
  try { ruleChecks(report); } catch (e) { report.errors.push(`rules: ${e.stack}`); }
  try { saveChecks(report); } catch (e) { report.errors.push(`save: ${e.stack}`); }
  try {
    const b = runBot({ untilLevel: 12, maxSec: 3600 });
    report.bot = { level: b.save.level, minutes: +(b.sec / 60).toFixed(1), lv10: +((b.reached[10] || 0) / 60).toFixed(1), workers: b.save.workers.length };
    check(report, 'bot reaches Lv12 within an hour', b.save.level >= 12, JSON.stringify(report.bot));
  } catch (e) { report.errors.push(`bot: ${e.stack}`); }
  try { await uiFlow(report, game); } catch (e) { report.errors.push(`ui: ${e.stack}`); }
  try {
    // every tune and jingle goes through the real player (instruments, chords, swing) without
    // an error; headless Edge plays no sound, so this checks the code, not the ears
    const errs = [];
    const onErr = e => errs.push(String(e.message || e.reason));
    window.addEventListener('error', onErr);
    window.addEventListener('unhandledrejection', onErr);
    unlockAudio();
    await wait(200);
    report.music = { audio: audioState() };
    if (audioState() === 'running') {
      for (const n of MUSIC_TRACKS) {
        playMusic(n);
        await wait(700);
        check(report, `music ${n} plays`, musicNow() === n);
      }
      for (const n of JINGLE_NAMES) { playJingle(n); await wait(300); }
      stopMusic();
    }
    window.removeEventListener('error', onErr);
    window.removeEventListener('unhandledrejection', onErr);
    check(report, 'music without errors', errs.length === 0, errs.join(' / '));
  } catch (e) { report.errors.push(`music: ${e.stack}`); }
  report.ms = Math.round(performance.now() - t0);
  report.ok = report.errors.length === 0;
  out(report);
}
