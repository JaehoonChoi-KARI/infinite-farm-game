// The farm screen: touch and mouse on the land (tap, double tap, drag, pinch), the HUD
// buttons, the worker shop, level-up and "welcome back" popups, and first-time tips.

import { Farm } from './farm.js';
import { Camera, Renderer, CELL } from './render.js';
import {
  CROPS, fmt, levelCost, tierOf, unlocksAt, WORKERS, WORKER_KEYS, maxWorkers, maxWorkerLevel,
  shopWorkerLevel, FEATURES, FEATURE_KEYS, SEED_COST, OFFLINE_MAX_SEC, OFFLINE_MIN_SEC, SMART_LEVEL, sellValue, josa, upkeepShare, CODEX_REWARD, CODEX_SELL_BONUS, nice,
} from './data.js';
import { sfx } from './audio.js';
import { playMusic, playJingle } from './music.js';
import { workerIcon, cropIcon } from './sprites.js';
import { CODEX } from './codex.js';
import { uiScale, tapWord } from './device.js';

const pct = x => +(x * 100).toFixed(1); // 0.009 → 0.9
const DRAG_PX = 9; // a finger moving less than this is a tap
const DOUBLE_TAP_MS = 420; // two taps on the same crop within this = harvest
const EDGE_PX = 46; // dragging near the screen edge scrolls the land
const PERSIST_SEC = 4; // save at least this often while playing

const el = (tag, cls, html) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
};

export class FarmScreen {
  constructor(game) {
    this.game = game;
    this.farm = new Farm(game.save);
    this.cam = new Camera();
    this.rend = new Renderer(this.farm, this.cam);
    this.pointers = new Map();
    this.drag = null; // { kind: 'crop'|'worker'|'pan'|'pending', ... }
    this.pinch = null;
    this.lastTap = null;
    this.persistT = 0;
    this.dirty = false;
    this.shown = {};
    this.modal = null;
  }

  // ---- mount ------------------------------------------------------------------------------------
  mount() {
    const g = this.game;
    const hud = g.hudRoot;
    hud.innerHTML = '';
    hud.classList.remove('hidden');
    this.ui = {};
    const top = el('div', 'hud-top');
    this.ui.money = el('div', 'money pill', '💰 <b>0</b>');
    this.ui.name = el('div', 'farm-name pill', '');
    this.ui.level = el('button', 'btn btn-level', '');
    this.ui.level.dataset.act = 'levelUp';
    this.ui.menu = el('button', 'btn btn-round btn-menu', '⚙️');
    this.ui.menu.dataset.act = 'menu';
    this.ui.codex = el('button', 'btn btn-codex', '📖 도감<span class="badge hidden"></span>');
    this.ui.codex.dataset.act = 'codex';
    top.append(this.ui.money, this.ui.name, this.ui.level, this.ui.codex, this.ui.menu);
    this.ui.feats = el('div', 'hud-feats');
    this.ui.featBtns = {};
    for (const k of FEATURE_KEYS) {
      const b = el('button', 'btn btn-feat hidden', `<span class="fi">${FEATURES[k].icon}</span><span class="fl">${FEATURES[k].name}</span>`);
      b.dataset.act = `feat:${k}`;
      this.ui.featBtns[k] = b;
      this.ui.feats.append(b);
    }
    const br = el('div', 'hud-br');
    this.ui.workers = el('button', 'btn btn-workers', '<span class="wi"></span><span>일꾼</span><span class="rest-mark hidden">💤</span>');
    this.ui.workers.dataset.act = 'shop';
    this.ui.workers.querySelector('.wi').append(workerIcon('planter', 40));
    const zoom = el('div', 'zoom');
    for (const [act, label] of [['zoomIn', '+'], ['zoomOut', '−'], ['zoomFit', '⤢']]) {
      const b = el('button', 'btn btn-round btn-zoom', label);
      b.dataset.act = act;
      zoom.append(b);
    }
    br.append(zoom, this.ui.workers);
    this.ui.hint = el('div', 'hint hidden');
    this.ui.toast = el('div', 'toast hidden');
    hud.append(top, this.ui.feats, br, this.ui.hint, this.ui.toast);
    hud.addEventListener('click', this.onHudClick = e => {
      const b = e.target.closest('[data-act]');
      if (b) this.act(b.dataset.act, b);
    });

    const c = g.canvas;
    this.handlers = {
      pointerdown: e => this.onDown(e),
      pointermove: e => this.onMove(e),
      pointerup: e => this.onUp(e),
      pointercancel: e => this.onUp(e, true),
      wheel: e => this.onWheel(e),
      contextmenu: e => { e.preventDefault(); this.cancelDrag(); },
    };
    for (const [k, fn] of Object.entries(this.handlers)) c.addEventListener(k, fn, { passive: false });
    this.onKey = e => { if (e.key === 'Escape') { if (this.drag) this.cancelDrag(); else if (this.modal) this.closeModal(); } };
    window.addEventListener('keydown', this.onKey);

    this.layout();
    this.cam.fit(this.farm.cols, this.farm.rows);
    this.refreshHud(true);
    playMusic(this.farm.level >= SMART_LEVEL ? 'smart' : 'farm');
    this.welcomeBack();
  }

  unmount() {
    const c = this.game.canvas;
    for (const [k, fn] of Object.entries(this.handlers)) c.removeEventListener(k, fn);
    window.removeEventListener('keydown', this.onKey);
    this.game.hudRoot.removeEventListener('click', this.onHudClick);
    this.game.hudRoot.innerHTML = '';
    this.game.hudRoot.classList.add('hidden');
    this.closeModal();
  }

  // Room the HUD takes around the land (in screen pixels).
  layout() {
    const v = this.game.view, s = uiScale;
    const feats = FEATURE_KEYS.some(k => this.farm.featureOn(k));
    this.cam.setArea(v, { top: 74 * s, bottom: 84 * s, left: (feats ? 96 : 16) * s, right: 16 * s });
    if (this.cam.auto) this.cam.fit(this.farm.cols, this.farm.rows); else this.cam.clamp(this.farm.cols, this.farm.rows);
  }

  // ---- every frame ----------------------------------------------------------------------------------
  update(dt) {
    const f = this.farm, s = f.save;
    if (!this.modal?.pause) {
      f.update(dt);
      s.stats.playSec += dt;
    }
    for (const e of f.events) this.onEvent(e);
    f.events.length = 0;
    this.edgeScroll(dt);
    this.persistT += dt;
    if (this.dirty && this.persistT > 1 || this.persistT > PERSIST_SEC) this.persist();
    this.refreshHud();
  }

  render(ctx, view, dt) {
    this.rend.draw(ctx, view, dt, this.drag && this.drag.kind !== 'pan' && this.drag.kind !== 'pending' ? this.drag : null);
  }

  persist() {
    this.persistT = 0;
    this.dirty = false;
    this.game.save.lastSeen = Date.now();
    this.game.persist();
  }

  onEvent(e) {
    this.rend.onEvent(e);
    const byHand = e.by === 'hand' || e.by === 'all';
    switch (e.type) {
      case 'plant': if (byHand) sfx.plant(); this.done('plant'); break;
      case 'water': if (byHand) sfx.water(); this.done('water'); break;
      case 'merge': sfx.merge(e.step); if (byHand) this.done('merge'); break;
      case 'harvest': sfx.harvest(); if (byHand) this.done('harvest'); break;
      case 'goldMade': sfx.gold(); playJingle('gold'); this.toast(`✨ ${josa(CROPS[CROPS.length - 1].name, '이', '가')} 나왔어요! 두 번 톡톡 눌러서 팔아요 (${fmt(this.farm.value(CROPS.length - 1))})`); break;
      case 'locked': sfx.locked(); this.toast(`🔒 ${josa(CROPS[e.next].name, '은', '는')} 농장 레벨 ${CROPS[e.next].unlock}에서 만들 수 있어요`); break;
      case 'noMoney': if (e.by === 'hand' || e.by === undefined) { sfx.denied(); this.toast(`돈이 모자라요 (${fmt(e.need)}원 필요해요)`); } break;
      case 'levelUp': this.onLevelUp(e.level); break;
      case 'land': this.layout(); break;
      case 'hire': sfx.hire(); this.done('worker'); break;
      case 'workerUp': sfx.workerUp(); this.done('workerMerge'); break;
      case 'workerMax': sfx.denied(); this.toast(`일꾼은 지금 레벨 ${maxWorkerLevel(this.farm.level)}까지 키울 수 있어요`); break;
      case 'full': sfx.denied(); this.toast(`일꾼은 ${maxWorkers(this.farm.level)}명까지 둘 수 있어요. 같은 일꾼끼리 합쳐 보세요!`); break;
      case 'codexRead': this.done('codex'); sfx.coins(); this.toast(`📖 ${CROPS[e.step].name} 공부 완료! 💰 ${fmt(e.reward)} 받았어요`); this.hudKey = ''; break;
      case 'codexDone': sfx.levelUp(); playJingle('gold'); break;
      case 'rest': this.hudKey = ''; this.toast(e.on ? '😴 심기 일꾼이 쉬어요. 씨앗을 안 사서 돈이 모여요' : '💪 심기 일꾼이 다시 씨앗을 심어요'); break;
      case 'gift': this.toast(`🎁 씨앗 살 돈을 선물로 받았어요 (${fmt(e.value)}원)`); break;
      default:
    }
    if (e.type !== 'ripe' && e.type !== 'pick') this.dirty = true;
  }

  // ---- input on the land --------------------------------------------------------------------------
  pos(e) {
    const r = this.game.canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }

  onDown(e) {
    e.preventDefault();
    if (this.modal) return;
    if (e.button === 2) { this.cancelDrag(); return; }
    try { this.game.canvas.setPointerCapture(e.pointerId); } catch { /* synthetic events */ }
    const [x, y] = this.pos(e);
    this.pointers.set(e.pointerId, { x, y });
    if (this.pointers.size === 2) {
      // two fingers: pinch to zoom (drop whatever one finger was doing)
      this.cancelDrag();
      const [a, b] = [...this.pointers.values()];
      this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
      return;
    }
    if (this.pointers.size > 2) return;
    const w = this.rend.workerAt(x, y);
    const i = this.rend.cellAt(x, y);
    this.drag = { kind: 'pending', id: e.pointerId, sx: x, sy: y, x, y, worker: w?.id ?? null, cell: i };
  }

  onMove(e) {
    if (!this.pointers.has(e.pointerId)) return;
    e.preventDefault();
    const [x, y] = this.pos(e);
    const p = this.pointers.get(e.pointerId);
    const px = p.x, py = p.y;
    p.x = x; p.y = y;
    const f = this.farm;
    if (this.pinch && this.pointers.size >= 2) {
      const [a, b] = [...this.pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      this.cam.pan(mx - this.pinch.mx, my - this.pinch.my, f.cols, f.rows);
      if (this.pinch.d > 10) this.cam.zoomAt(mx, my, d / this.pinch.d, f.cols, f.rows);
      this.pinch = { d, mx, my };
      return;
    }
    const d = this.drag;
    if (!d || d.id !== e.pointerId) return;
    d.x = x; d.y = y;
    if (d.kind === 'pending' && Math.hypot(x - d.sx, y - d.sy) > DRAG_PX) {
      if (d.worker !== null) {
        this.drag = { kind: 'worker', id: d.id, wid: d.worker, x, y };
        f.setHeld(d.worker, true);
        sfx.pick();
      } else if (d.cell >= 0 && f.cell(d.cell)) {
        this.drag = { kind: 'crop', id: d.id, from: d.cell, x, y, moved: true, over: -1, ok: null };
        sfx.pick();
      } else {
        this.drag = { kind: 'pan', id: d.id };
      }
    }
    const g = this.drag;
    if (g.kind === 'pan') { this.cam.pan(x - px, y - py, f.cols, f.rows); return; }
    if (g.kind === 'crop' || g.kind === 'worker') this.trackDrag(x, y);
  }

  trackDrag(x, y) {
    const g = this.drag, f = this.farm;
    [g.wx, g.wy] = this.cam.toWorld(x, y);
    g.x = x; g.y = y;
    if (g.kind === 'crop') {
      // aim at the cell under the crop picture (drawn a little above the finger)
      const i = this.rend.cellAt(x, y - CELL * 0.25 * this.cam.z);
      g.over = i;
      const a = f.cell(g.from), b = i >= 0 ? f.cell(i) : null;
      g.ok = i < 0 || i === g.from ? null : b && a && a.s >= 0 && b.s === a.s ? (a.s >= f.cap ? 'locked' : 'merge') : b ? 'swap' : 'move';
    } else {
      const w = f.worker(g.wid);
      const t = this.rend.workerAt(x, y, g.wid);
      g.target = t && w && t.t === w.t && t.lv === w.lv ? t.id : null;
      g.wy += CELL * 0.3; // feet a little below the finger
    }
  }

  onUp(e, cancelled = false) {
    if (!this.pointers.has(e.pointerId)) return;
    this.pointers.delete(e.pointerId);
    try { this.game.canvas.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    if (this.pinch) { if (this.pointers.size < 2) this.pinch = null; this.drag = null; return; }
    const d = this.drag;
    if (!d || d.id !== e.pointerId) return;
    this.drag = null;
    if (cancelled) { if (d.kind === 'worker') this.farm.setHeld(d.wid, false); return; }
    const f = this.farm;
    if (d.kind === 'pending') { this.tap(d); return; }
    if (d.kind === 'crop') {
      if (d.over >= 0 && d.over !== d.from) {
        const r = f.move(d.from, d.over);
        if (r === 'move' || r === 'swap') sfx.drop();
      }
      return;
    }
    if (d.kind === 'worker') {
      const w = f.worker(d.wid);
      if (d.target !== null && d.target !== undefined) {
        const r = f.mergeWorkers(d.wid, d.target);
        if (r !== 'merge') this.place(w, d);
      } else this.place(w, d);
      f.setHeld(d.wid, false);
    }
  }

  place(w, d) {
    if (!w) return;
    this.farm.placeWorker(w.id, d.wx / CELL, d.wy / CELL);
    sfx.drop();
  }

  cancelDrag() {
    const d = this.drag;
    if (d?.kind === 'worker') this.farm.setHeld(d.wid, false);
    this.drag = null;
  }

  tap(d) {
    const f = this.farm;
    if (d.worker !== null) {
      const w = f.worker(d.worker);
      if (w) {
        sfx.select();
        const extra = w.t === 'planter' ? (f.plantingOn() ? ' 일꾼 버튼에서 쉬게 할 수 있어요.' : ' 지금은 쉬는 중이에요 💤') : '';
        this.toast(`${WORKERS[w.t].icon} ${WORKERS[w.t].name} Lv${w.lv}: ${WORKERS[w.t].desc}. 같은 일꾼끼리 끌어다 겹치면 레벨업!${extra}`);
      }
      return;
    }
    const i = d.cell;
    if (i < 0) return;
    const c = f.cell(i);
    if (!c) { f.plant(i); return; }
    if (c.s === -1) { if (!f.water(i)) this.toast('물을 이미 줬어요. 곧 자라요!'); return; }
    const now = performance.now();
    if (this.lastTap && this.lastTap.i === i && now - this.lastTap.t < DOUBLE_TAP_MS) {
      this.lastTap = null;
      f.harvest(i);
      return;
    }
    this.lastTap = { i, t: now };
    sfx.select();
    if (!this.shown.tapCrop) {
      this.shown.tapCrop = true;
      this.toast(`${CROPS[c.s].name}: 두 번 톡톡 누르면 ${fmt(f.value(c.s))}원에 팔아요`);
    }
  }

  onWheel(e) {
    e.preventDefault();
    const [x, y] = this.pos(e);
    this.cam.zoomAt(x, y, Math.exp(-e.deltaY * 0.0015), this.farm.cols, this.farm.rows);
  }

  // While dragging a crop or worker near the edge, the land scrolls under it.
  edgeScroll(dt) {
    const d = this.drag;
    if (!d || (d.kind !== 'crop' && d.kind !== 'worker')) return;
    const a = this.cam.area, v = this.game.view;
    let dx = 0, dy = 0;
    if (d.x < EDGE_PX) dx = 1; else if (d.x > v.w - EDGE_PX) dx = -1;
    if (d.y < a.y + EDGE_PX * 0.5) dy = 1; else if (d.y > v.h - EDGE_PX) dy = -1;
    if (!dx && !dy) return;
    const sp = 420 * dt;
    this.cam.pan(dx * sp, dy * sp, this.farm.cols, this.farm.rows);
    this.trackDrag(d.x, d.y);
  }

  // ---- buttons ----------------------------------------------------------------------------------------
  act(a, btn) {
    const f = this.farm;
    if (a === 'levelUp') {
      if (f.save.money < levelCost(f.level)) { sfx.denied(); this.toast(`레벨업에 ${fmt(levelCost(f.level))}원이 필요해요. 채소를 합쳐서 팔아요!`); return; }
      f.levelUp();
    } else if (a === 'codex') {
      sfx.select();
      this.openCodex();
    } else if (a === 'menu') {
      sfx.select();
      this.openMenu();
    } else if (a === 'shop') {
      sfx.select();
      this.openShop();
    } else if (a.startsWith('feat:')) {
      const k = a.slice(5);
      const n = f.useFeature(k);
      if (n > 0) sfx.confirm(); else if (n === 0) { sfx.denied(); this.toast('지금은 할 일이 없어요'); } else sfx.denied();
    } else if (a === 'zoomIn' || a === 'zoomOut') {
      sfx.select();
      this.cam.zoomAt(this.cam.cx, this.cam.cy, a === 'zoomIn' ? 1.35 : 1 / 1.35, f.cols, f.rows);
    } else if (a === 'zoomFit') {
      sfx.select();
      this.cam.auto = true;
      this.cam.fit(f.cols, f.rows);
    }
  }

  refreshHud(force = false) {
    const f = this.farm, s = f.save, u = this.ui;
    const cost = levelCost(f.level);
    const key = `${Math.floor(s.money)}|${f.level}|${s.workers.length}|${s.codex.read.length}|${s.rest.plant}`;
    if (force || key !== this.hudKey) {
      this.hudKey = key;
      u.money.innerHTML = `💰 <b>${fmt(s.money)}</b>`;
      u.name.innerHTML = `<span class="tier tier-${tierOf(f.level).key}">${tierOf(f.level).name}</span> <b>Lv ${f.level}</b>`;
      const can = s.money >= cost;
      u.level.innerHTML = `⬆️ 레벨업 <small>${fmt(cost)}</small><i style="--p:${Math.min(1, s.money / cost)}"></i>`;
      u.level.classList.toggle('ready', can);
      const anyWorker = WORKER_KEYS.some(k => f.workerUnlocked(k));
      u.workers.classList.toggle('hidden', !anyWorker);
      u.workers.querySelector('.rest-mark').classList.toggle('hidden', f.plantingOn());
      u.workers.classList.toggle('ready', anyWorker && f.canHire() && WORKER_KEYS.some(k => f.workerUnlocked(k) && s.money >= f.workerPrice(k)));
      let feats = false;
      for (const k of FEATURE_KEYS) {
        const on = f.featureOn(k);
        feats ||= on;
        u.featBtns[k].classList.toggle('hidden', !on);
      }
      u.feats.classList.toggle('hidden', !feats);
      const unread = f.codexUnread().length;
      const badge = u.codex.querySelector('.badge');
      badge.textContent = unread;
      badge.classList.toggle('hidden', !unread);
      u.codex.classList.toggle('ready', unread > 0);
      this.refreshHint();
      if (this.modal?.kind === 'shop') this.fillShop();
    }
    for (const k of FEATURE_KEYS) {
      if (!f.featureOn(k)) continue;
      const left = f.cool[k] || 0;
      u.featBtns[k].style.setProperty('--cool', (left / FEATURES[k].cool).toFixed(3));
      u.featBtns[k].classList.toggle('cooling', left > 0);
    }
  }

  // ---- tips for the first time --------------------------------------------------------------------------
  done(key) {
    const h = this.game.save.hints;
    if (!h[key]) { h[key] = 1; this.dirty = true; this.refreshHint(); }
  }

  refreshHint() {
    const f = this.farm, h = f.save.hints;
    const t = tapWord();
    let msg = '';
    if (!h.plant) msg = `빈 땅을 ${t}! 씨앗을 심어요 (${SEED_COST}원)`;
    else if (!h.water) msg = `씨앗을 ${t}! 물을 주면 빨리 자라요 💧`;
    else if (!h.merge) msg = '같은 채소를 끌어다 겹치면 더 좋은 채소가 돼요!';
    else if (!h.harvest) msg = `채소를 두 번 ${t}${t}! 팔아서 돈을 벌어요 💰`;
    else if (!h.level && f.level === 1) msg = '돈이 모이면 위의 ⬆️ 레벨업을 눌러요!';
    else if (!h.worker && f.workerUnlocked('planter')) msg = '오른쪽 아래 일꾼 버튼에서 일꾼을 살 수 있어요!';
    else if (!h.codex && f.codexUnread().length && f.level >= 2) msg = '위의 📖 도감을 눌러 채소 공부를 해 봐요! 퀴즈를 맞히면 돈을 받아요';
    else if (!h.workerMerge && this.hasWorkerPair()) msg = '같은 일꾼끼리 끌어다 겹치면 일꾼이 레벨업해요!';
    if (msg !== this.hintMsg) {
      this.hintMsg = msg;
      this.ui.hint.textContent = msg;
      this.ui.hint.classList.toggle('hidden', !msg);
    }
  }

  hasWorkerPair() {
    const ws = this.farm.save.workers, max = maxWorkerLevel(this.farm.level);
    return ws.some((a, i) => ws.some((b, j) => j > i && a.t === b.t && a.lv === b.lv && a.lv < max));
  }

  toast(msg) {
    const t = this.ui.toast;
    t.textContent = msg;
    t.classList.remove('hidden');
    t.classList.remove('pop');
    void t.offsetWidth;
    t.classList.add('pop');
    clearTimeout(this.toastT);
    this.toastT = setTimeout(() => t.classList.add('hidden'), 2600);
  }

  // ---- popups -----------------------------------------------------------------------------------------
  openModal(kind, html, { pause = false, onClose = null } = {}) {
    this.closeModal();
    this.cancelDrag();
    const root = el('div', `modal modal-${kind}`);
    const card = el('div', 'card', html);
    root.append(card);
    root.addEventListener('click', e => {
      if (e.target === root) this.closeModal();
      const b = e.target.closest('[data-m]');
      if (b) this.modalAct(b.dataset.m, b);
    });
    this.game.overlay.append(root);
    this.modal = { kind, root, card, pause, onClose };
    return card;
  }

  closeModal() {
    if (!this.modal) return;
    const m = this.modal;
    this.modal = null;
    m.root.remove();
    m.onClose?.();
  }

  modalAct(a, b) {
    const f = this.farm, g = this.game;
    if (a === 'close') { sfx.select(); this.closeModal(); return; }
    if (a === 'codexList') { sfx.select(); this.openCodex(); return; }
    if (a.startsWith('page:')) {
      const k = +a.slice(5);
      if (f.codexOpen(k)) { sfx.select(); this.openPage(k); } else { sfx.denied(); this.toast(`농장 레벨 ${CROPS[k].unlock}이 되면 열려요`); }
      return;
    }
    if (a.startsWith('quiz:')) {
      const [k, c] = a.slice(5).split(',').map(Number);
      const r = f.answerCodex(k, c, CODEX[k].quiz.answer);
      const box = this.modal.card.querySelector('.quiz-result');
      for (const q of this.modal.card.querySelectorAll('.quiz-choice')) q.classList.toggle('picked', q === b);
      if (r === 'wrong') { sfx.denied(); box.innerHTML = '🤔 아쉬워요! 위의 글을 다시 읽고 골라 봐요.'; b.classList.add('wrong'); return; }
      b.classList.add('right');
      if (r === 'read') box.innerHTML = `🎉 정답이에요! 💰 <b>${fmt(this.lastCodexReward())}</b> 받았어요${f.codexDone() ? '<br>🏅 도감을 다 읽었어요! 이제 모든 채소를 <b>' + Math.round(CODEX_SELL_BONUS * 100) + '%</b> 더 비싸게 팔아요' : ''}`;
      else box.innerHTML = '🎉 정답이에요! (보상은 처음 한 번만 받아요)';
      sfx.confirm();
      return;
    }
    if (a === 'rest') {
      f.setPlanting(!f.plantingOn());
      sfx.select();
      this.fillShop();
      return;
    }
    if (a.startsWith('hire:')) {
      const w = f.hire(a.slice(5));
      if (w) this.fillShop();
      return;
    }
    if (a === 'sound') { g.setSound(!g.prefs.sound); sfx.select(); this.openMenu(); return; }
    if (a === 'music') { g.setMusic(!g.prefs.music); sfx.select(); this.openMenu(); return; }
    if (a === 'help') { sfx.select(); this.openHelp(); return; }
    if (a === 'title') { sfx.select(); this.closeModal(); this.persist(); g.exitToTitle(); }
  }

  onLevelUp(level) {
    sfx.levelUp();
    playJingle('levelUp');
    this.done('level');
    this.layout();
    if (level === SMART_LEVEL) playMusic('smart');
    if (this.modal && this.modal.kind !== 'level') {
      // reading the 도감 or shopping: don't pull the page away, just say it
      this.toast(`🎉 농장 레벨 ${level}! ${unlocksAt(level)[0]}`);
      return;
    }
    const items = unlocksAt(level);
    const tier = tierOf(level);
    const card = this.openModal('level', `
      <div class="big-emoji">🎉</div>
      <h2>농장 레벨 ${level}!</h2>
      <p class="sub">${tier.name}</p>
      <ul>${items.map(x => `<li>${x}</li>`).join('')}</ul>
      <button class="btn btn-main" data-m="close">좋아요!</button>`);
    clearTimeout(this.levelT);
    // a short notice closes itself so playing goes on
    if (items.length <= 1) this.levelT = setTimeout(() => { if (this.modal?.card === card) this.closeModal(); }, 1800);
  }

  openShop() {
    this.openModal('shop', '<h2>👨‍🌾 일꾼</h2><p class="sub"></p><div class="shop-list"></div><button class="btn btn-main" data-m="close">닫기</button>');
    this.fillShop();
  }

  fillShop() {
    const f = this.farm, card = this.modal.card;
    card.querySelector('.sub').innerHTML = `🍚 일꾼들은 밥으로 수확한 채소의 <b>${pct(upkeepShare(f.save.workers.length))}%</b>를 먹어요 (한 명에 ${pct(upkeepShare(1))}%)<br>일꾼 <b>${f.save.workers.length} / ${maxWorkers(f.level)}</b>명 · 새 일꾼은 <b>Lv ${shopWorkerLevel(f.level)}</b> · 같은 일꾼끼리 끌어다 겹치면 레벨업 (최대 Lv ${maxWorkerLevel(f.level)})`;
    const list = card.querySelector('.shop-list');
    list.innerHTML = '';
    for (const k of WORKER_KEYS) {
      const W = WORKERS[k];
      const row = el('div', 'shop-row');
      const pic = el('div', 'shop-pic');
      pic.append(workerIcon(k, 64, shopWorkerLevel(f.level)));
      const rest = k === 'planter' && !f.plantingOn();
      const info = el('div', 'shop-info', `<b>${W.name}${rest ? ' 💤' : ''}</b><span>${W.desc}${k === 'robot' && rest ? ' (지금은 씨앗 심기만 쉬어요)' : ''}</span><small>가진 수: ${f.owned(k)}명</small>`);
      row.append(pic, info);
      if (!f.workerUnlocked(k)) {
        row.classList.add('locked');
        row.append(el('div', 'shop-lock', `🔒 Lv ${W.unlock}`));
      } else {
        const price = f.workerPrice(k);
        const b = el('button', 'btn btn-buy', `사기<br><small>${fmt(price)}</small>`);
        b.dataset.m = `hire:${k}`;
        b.disabled = f.save.money < price || !f.canHire();
        if (k === 'planter') {
          // 일하기 / 쉬기: stop buying seeds when saving up money
          const t = el('button', `btn btn-rest ${rest ? 'off' : ''}`, rest ? '😴 쉬는 중<br><small>눌러서 일하기</small>' : '💪 일하는 중<br><small>눌러서 쉬기</small>');
          t.dataset.m = 'rest';
          row.append(t);
        }
        row.append(b);
      }
      list.append(row);
    }
  }

  openMenu() {
    const p = this.game.prefs;
    this.openModal('menu', `
      <h2>⚙️ 메뉴</h2>
      <div class="menu-list">
        <button class="btn" data-m="close">▶️ 계속하기</button>
        <button class="btn" data-m="sound">${p.sound ? '🔊 효과음 켜짐' : '🔇 효과음 꺼짐'}</button>
        <button class="btn" data-m="music">${p.music ? '🎵 음악 켜짐' : '🎵 음악 꺼짐'}</button>
        <button class="btn" data-m="help">❓ 하는 방법</button>
        <button class="btn" data-m="title">🏠 처음 화면으로</button>
      </div>`, { pause: true });
  }

  lastCodexReward() { return this.codexReward ?? 0; }

  // 도감: a card for every crop; locked ones show only a shadow and the level that opens them.
  openCodex() {
    const f = this.farm;
    const read = f.save.codex.read.length;
    const card = this.openModal('codex', `
      <h2>📖 채소 도감</h2>
      <p class="sub">${read} / ${CROPS.length} 공부했어요 · 퀴즈를 맞히면 💰 보상 · 다 읽으면 🏅 파는 값 +${Math.round(CODEX_SELL_BONUS * 100)}%</p>
      <div class="codex-grid"></div>
      <button class="btn btn-main" data-m="close">닫기</button>`);
    const grid = card.querySelector('.codex-grid');
    CROPS.forEach((c, k) => {
      const open = f.codexOpen(k), done = f.codexRead(k);
      const b = el('button', `codex-card ${open ? '' : 'locked'} ${done ? 'done' : ''}`);
      b.dataset.m = `page:${k}`;
      const pic = cropIcon(k, 64);
      if (!open) pic.classList.add('shadow');
      b.append(pic, el('span', 'cn', open ? c.name : '???'), el('small', '', open ? (done ? '✅ 읽음' : '✨ 새 글') : `🔒 Lv ${c.unlock}`));
      grid.append(b);
    });
  }

  openPage(k) {
    const f = this.farm, P = CODEX[k], c = CROPS[k];
    const done = f.codexRead(k);
    const card = this.openModal('page', `
      <div class="page-head"></div>
      <div class="page-body">
        <table class="page-facts">
          <tr><th>식물 가족</th><td>${P.family}</td></tr>
          <tr><th>고향</th><td>${P.origin}</td></tr>
          <tr><th>먹는 부분</th><td>${P.part}</td></tr>
        </table>
        ${P.sections.map(([t, x]) => `<h3>${t}</h3><p>${x}</p>`).join('')}
        <div class="page-fact">💡 <b>신기한 사실</b><br>${P.fact}</div>
        <div class="quiz">
          <h3>🧪 퀴즈 ${done ? '<small>(✅ 이미 맞혔어요)</small>' : `<small>(맞히면 💰 ${fmt(nice(levelCost(f.level) * CODEX_REWARD))})</small>`}</h3>
          <p>${P.quiz.q}</p>
          <div class="quiz-choices">${P.quiz.choices.map((q, i) => `<button class="btn quiz-choice" data-m="quiz:${k},${i}">${q}</button>`).join('')}</div>
          <p class="quiz-result"></p>
        </div>
      </div>
      <div class="page-btns"><button class="btn" data-m="codexList">◀ 도감</button><button class="btn btn-main" data-m="close">닫기</button></div>`);
    this.codexReward = nice(levelCost(f.level) * CODEX_REWARD);
    const head = card.querySelector('.page-head');
    head.append(cropIcon(k, 96), el('div', '', `<h2>${c.name}</h2><span class="sub">${k + 1}번째 채소 · 파는 값 ${fmt(f.value(k))}${done ? '' : ' · 끝까지 읽고 아래 퀴즈를 풀어요 👇'}</span>`));
  }

  openHelp() {
    const t = tapWord();
    this.openModal('help', `
      <h2>❓ 하는 방법</h2>
      <ul class="help">
        <li>🌱 빈 땅을 <b>${t}</b>하면 씨앗을 심어요 (${SEED_COST}원).</li>
        <li>💧 자라는 씨앗을 <b>${t}</b>하면 물을 줘서 3배 빨리 자라요.</li>
        <li>🤝 같은 채소를 <b>끌어다 겹치면</b> 더 비싼 채소가 돼요. 벼 → 당근 → 토마토 → … → 고추 → <b>황금채소</b>!</li>
        <li>🧺 채소를 <b>두 번 ${t}${t}</b>하면 팔아서 돈을 벌어요. 주황 동그라미가 붙은 채소는 지금 레벨에서 더 못 합쳐요.</li>
        <li>⬆️ 돈이 모이면 <b>레벨업</b>! 땅이 넓어지고, 새 채소와 일꾼과 편한 버튼이 생겨요.</li>
        <li>👨‍🌾 일꾼은 밭을 돌아다니며 일해요. 같은 일꾼끼리 끌어다 겹치면 레벨업해요. 일꾼은 밥으로 수확한 채소를 조금 먹어요 🍚.</li>
        <li>😴 돈을 모으고 싶으면 일꾼 버튼에서 심기 일꾼을 <b>쉬게</b> 해요. 씨앗을 안 사요.</li>
        <li>🔍 두 손가락으로 벌리거나 오므려서 크게·작게 봐요. 빈 곳을 끌면 밭이 움직여요.</li>
        <li>🌙 게임을 꺼 둬도 일꾼이 조금 일해요 (최대 ${OFFLINE_MAX_SEC / 3600}시간까지만 쳐요).</li>
      </ul>
      <button class="btn btn-main" data-m="close">알겠어요!</button>`, { pause: true });
  }

  // "돌아온 보상": the time since the farm was last seen.
  welcomeBack() {
    const s = this.farm.save;
    const away = (Date.now() - (s.lastSeen || Date.now())) / 1000;
    s.lastSeen = Date.now();
    if (away < OFFLINE_MIN_SEC) return;
    const r = this.farm.runOffline(away);
    this.persist();
    if (r.earned <= 0 && r.ripe <= 0) return;
    const hours = away >= 3600 ? `${Math.floor(away / 3600)}시간 ` : '';
    const mins = `${Math.floor((away % 3600) / 60)}분`;
    this.openModal('back', `
      <div class="big-emoji">🌙</div>
      <h2>다시 왔어요!</h2>
      <p class="sub">${hours}${mins} 동안 농장을 비웠어요${away > OFFLINE_MAX_SEC ? ` (최대 ${OFFLINE_MAX_SEC / 3600}시간까지만 쳐요)` : ''}</p>
      <ul>
        ${r.earned > 0 ? `<li>👨‍🌾 일꾼들이 <b>💰 ${fmt(r.earned)}</b> 벌었어요</li>` : '<li>일꾼이 있으면 꺼 둔 동안에도 돈을 조금 벌어요</li>'}
        ${r.ripe > 0 ? `<li>🌾 씨앗 ${r.ripe}개가 다 자랐어요</li>` : ''}
      </ul>
      <button class="btn btn-main" data-m="close">좋아요!</button>`);
    if (r.earned > 0) sfx.coins();
    this.lastOffline = r;
  }

  // The app went to the background and came back.
  onHidden() { this.persist(); }
  onVisible() { this.welcomeBack(); }
}

export { cropIcon };
