// Boot, the main loop, and switching between the menu screens and the farm.

import { unlockAudio, setSoundEnabled } from './audio.js';
import { playMusic, stopMusic, setMusicEnabled, resumeMusic } from './music.js';
import { defaultSave, loadSlot, writeSlot, loadPrefs, writePrefs, defaultPrefs, useTestStorage } from './save.js';
import { SCREENS } from './screens.js';
import { FarmScreen } from './farm-ui.js';
import { fitUi } from './device.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const uiRoot = document.getElementById('ui');
const hudRoot = document.getElementById('hud');
const overlay = document.getElementById('overlay');

const params = new URLSearchParams(location.search);
const testMode = params.has('autotest') || params.has('shot');
if (testMode) useTestStorage();

const view = { w: 0, h: 0, dpr: 1 };
function resize() {
  fitUi();
  view.dpr = Math.min(2, window.devicePixelRatio || 1);
  view.w = window.innerWidth;
  view.h = window.innerHeight;
  canvas.width = Math.round(view.w * view.dpr);
  canvas.height = Math.round(view.h * view.dpr);
  game.farm?.layout();
  if (!game.farm) clearCanvas();
}
function clearCanvas() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#bfe9ff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
}

const game = {
  canvas,
  hudRoot,
  overlay,
  view,
  testMode,
  prefs: testMode ? defaultPrefs() : loadPrefs(),
  slot: null,
  save: defaultSave(),
  farm: null, // the FarmScreen while playing
  screen: null,
  screenName: '',
  updateReady: false,

  persist() {
    if (this.slot) writeSlot(this.slot, this.save);
  },
  savePrefs() {
    if (!testMode) writePrefs(this.prefs);
  },

  applyUpdateIfIdle() {
    if (this.updateReady && !this.farm && (this.screenName === 'title' || this.screenName === 'slots')) location.reload();
  },
  async checkForUpdate() {
    try {
      const reg = await navigator.serviceWorker?.getRegistration();
      await reg?.update();
    } catch { /* offline: just reload from cache */ }
    location.reload();
  },

  // Continue the slot's farm, or start a new one if it is empty.
  openSlot(n) {
    this.prefs.lastSlot = n;
    this.savePrefs();
    this.slot = n;
    this.save = loadSlot(n) || defaultSave();
    this.persist();
    this.startFarm();
  },

  startFarm() {
    this.hideScreen();
    if (this.farm) this.farm.unmount();
    this.farm = new FarmScreen(this);
    this.farm.mount();
  },

  exitToTitle() {
    if (this.farm) { this.farm.persist(); this.farm.unmount(); }
    this.farm = null;
    this.slot = null;
    this.save = defaultSave();
    clearCanvas();
    this.show('title');
  },

  show(name, arg) {
    this.hideScreen();
    const scr = SCREENS[name](this, arg);
    this.screen = scr;
    this.screenName = name;
    uiRoot.appendChild(scr.el);
    scr.mount?.();
    if (typeof scr.music === 'string') playMusic(scr.music);
    else if (scr.music === null) stopMusic();
    this.applyUpdateIfIdle();
  },

  hideScreen() {
    if (this.screen) {
      this.screen.unmount?.();
      this.screen.el.remove();
    }
    this.screen = null;
    this.screenName = '';
  },

  setSound(on) {
    this.prefs.sound = on;
    setSoundEnabled(on);
    this.savePrefs();
  },

  setMusic(on) {
    this.prefs.music = on;
    setMusicEnabled(on);
    this.savePrefs();
  },
};

let last = performance.now();
function tick(now) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  if (game.farm) {
    game.farm.update(dt);
    if (game.farm) game.farm.render(ctx, view, dt);
  }
}
function frame(now) {
  tick(now);
  requestAnimationFrame(frame);
}

function setupServiceWorker() {
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
    // iPad keeps home-screen apps suspended instead of relaunching them, so also look for
    // a new version whenever the app comes back to the foreground.
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) reg.update().catch(() => {});
    });
  }).catch(() => {});
  // A newer version took over: reload, but only on the title or slot screen.
  let hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) { hadController = true; return; }
    game.updateReady = true;
    game.applyUpdateIfIdle();
  });
}

function boot() {
  resize();
  window.addEventListener('resize', resize);
  window.addEventListener('contextmenu', e => e.preventDefault());
  // iOS: double-tap zoom and long-press menus get in the way of fast tapping
  document.addEventListener('dblclick', e => e.preventDefault(), { passive: false });
  document.addEventListener('gesturestart', e => e.preventDefault());
  const unlock = () => { unlockAudio(); setTimeout(resumeMusic, 50); };
  window.addEventListener('pointerdown', unlock, true);
  window.addEventListener('touchend', unlock, { passive: true });
  window.addEventListener('click', unlock, true);
  document.addEventListener('visibilitychange', () => {
    // save when the app goes away; pay the "welcome back" when it returns
    if (document.hidden) game.farm?.onHidden();
    else { last = performance.now(); game.farm?.onVisible(); }
  });
  window.addEventListener('pagehide', () => game.farm?.onHidden());
  setSoundEnabled(game.prefs.sound);
  setMusicEnabled(game.prefs.music);

  if (testMode) {
    import('./autotest.js').then(m => m.run({ game, view, params }));
  } else {
    game.show('title');
    try { navigator.storage?.persist?.(); } catch { /* best effort */ }
    const secure = location.protocol === 'https:' || location.hostname === 'localhost';
    if ('serviceWorker' in navigator && secure) setupServiceWorker();
  }
  requestAnimationFrame(frame);
  // headless test browsers may not fire animation frames: keep the game running on a timer too
  if (testMode) setInterval(() => tick(performance.now()), 1000 / 30);
}

window.__game = game;
boot();
