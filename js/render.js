// Draws the farm: the background of the farm tier, the land, crops, seeds, workers walking
// about, and little effects. A camera handles 줌 and moving around the land.

import { cropSprite, drawSeed, drawWorker, INK } from './sprites.js';
import { fmt, tierOf, CROPS } from './data.js';

export const CELL = 64; // world units per cell
export const MAX_CELL_PX = 140; // the closest zoom: a cell this many screen pixels wide
export const MIN_TOUCH_PX = 44; // smaller than this, a finger struggles: zoom in to drag

// ---- camera -----------------------------------------------------------------------------------
export class Camera {
  constructor() {
    this.x = 0; this.y = 0; this.z = 1;
    this.auto = true; // follows the land size until the player zooms or pans by hand
    this.area = { x: 0, y: 0, w: 1, h: 1 }; // the screen area the field may use
  }

  setArea(view, insets) {
    this.area = { x: insets.left, y: insets.top, w: Math.max(50, view.w - insets.left - insets.right), h: Math.max(50, view.h - insets.top - insets.bottom) };
  }

  fitZoom(cols, rows) {
    return Math.min(this.area.w / (cols * CELL), this.area.h / (rows * CELL));
  }
  limits(cols, rows) {
    const fit = this.fitZoom(cols, rows);
    const max = MAX_CELL_PX / CELL;
    return { min: Math.min(fit, max) * 0.92, max: Math.max(max, Math.min(fit, max)) };
  }

  fit(cols, rows) {
    const { max } = this.limits(cols, rows);
    this.z = Math.min(this.fitZoom(cols, rows), max);
    this.x = (cols * CELL) / 2;
    this.y = (rows * CELL) / 2;
  }

  get cx() { return this.area.x + this.area.w / 2; }
  get cy() { return this.area.y + this.area.h / 2; }
  toScreen(wx, wy) { return [(wx - this.x) * this.z + this.cx, (wy - this.y) * this.z + this.cy]; }
  toWorld(sx, sy) { return [(sx - this.cx) / this.z + this.x, (sy - this.cy) / this.z + this.y]; }

  zoomAt(sx, sy, factor, cols, rows) {
    const { min, max } = this.limits(cols, rows);
    const [wx, wy] = this.toWorld(sx, sy);
    this.z = Math.max(min, Math.min(max, this.z * factor));
    // keep the point under the finger in place
    this.x = wx - (sx - this.cx) / this.z;
    this.y = wy - (sy - this.cy) / this.z;
    this.auto = false;
    this.clamp(cols, rows);
  }

  pan(dx, dy, cols, rows) {
    this.x -= dx / this.z;
    this.y -= dy / this.z;
    this.auto = false;
    this.clamp(cols, rows);
  }

  // The land never leaves the screen: its middle stays inside the visible area.
  clamp(cols, rows) {
    const W = cols * CELL, H = rows * CELL;
    const hw = this.area.w / 2 / this.z, hh = this.area.h / 2 / this.z;
    const fx = (lo, hi, v) => (lo > hi ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, v)));
    this.x = fx(hw - CELL, W - hw + CELL, this.x);
    this.y = fx(hh - CELL, H - hh + CELL, this.y);
  }

  cellPx() { return CELL * this.z; }
}

// ---- tier looks ---------------------------------------------------------------------------------
const LOOKS = {
  garden: { sky: '#bfe9ff', ground: '#9edb7e', dots: '#b7ea92', soil: '#d8a36b', soilIn: '#e3b47f', wet: '#b07a4e', edge: '#8bc96b' },
  greenhouse: { sky: '#d6f2ff', ground: '#a6e0a0', dots: '#c4f0b5', soil: '#d4a06a', soilIn: '#e2b27e', wet: '#ad784c', edge: '#e9fbff' },
  silver: { sky: '#e4ecf5', ground: '#c9d6e3', dots: '#dde7f0', soil: '#cfa070', soilIn: '#ddb385', wet: '#a87752', edge: '#f4f8fc' },
  gold: { sky: '#fff3c4', ground: '#f6dc85', dots: '#fbe9a8', soil: '#d39c62', soilIn: '#e2b075', wet: '#ad7449', edge: '#ffd23f' },
  smart: { sky: '#d4fbf3', ground: '#9fe6d8', dots: '#bdf3e8', soil: '#c99a6a', soilIn: '#d9ad80', wet: '#a5764c', edge: '#5be0c8' },
};

// ---- renderer ---------------------------------------------------------------------------------
export class Renderer {
  constructor(farm, cam) {
    this.farm = farm;
    this.cam = cam;
    this.fx = []; // effects: { kind, x, y, t, life, ... } in world units
    this.time = 0;
    this.bumps = new Map(); // cell → time of a little squash (merge, plant)
  }

  // Effects from farm events (called by the game for every event).
  onEvent(e) {
    const f = this.farm;
    const at = i => { const [x, y] = f.xy(i); return [x * CELL + CELL / 2, y * CELL + CELL / 2]; };
    if (e.i !== undefined && e.i >= 0 && e.i < f.save.cells.length) this.bumps.set(e.i, this.time);
    switch (e.type) {
      case 'harvest': {
        const [x, y] = at(e.i);
        this.fx.push({ kind: 'text', x, y, t: 0, life: 1.2, text: `+${fmt(e.value)}`, color: e.step === CROPS.length - 1 ? '#ffb800' : '#ffffff', big: e.step >= 8 });
        // the workers' share, smaller and below: 🍚 for farmers, 🔋 when only robots work
        if (e.food > 0) this.fx.push({ kind: 'text', x, y: y + CELL * 0.45, t: 0, life: 1.2, text: `${this.farm.save.workers.every(w => w.t === 'robot') ? '🔋' : '🍚'}-${fmt(e.food)}`, color: '#ffe1a8', small: true });
        this.burst(x, y, '#ffd84d', 6);
        break;
      }
      case 'merge': { const [x, y] = at(e.i); this.fx.push({ kind: 'ring', x, y, t: 0, life: 0.45 }); this.burst(x, y, '#ffffff', 5); break; }
      case 'goldMade': { const [x, y] = at(e.i); this.burst(x, y, '#ffd23f', 18); this.fx.push({ kind: 'ring', x, y, t: 0, life: 0.9, gold: true }); break; }
      case 'water': { const [x, y] = at(e.i); this.fx.push({ kind: 'drops', x, y, t: 0, life: 0.5 }); break; }
      case 'plant': { const [x, y] = at(e.i); this.burst(x, y + CELL * 0.15, '#c99367', 4); break; }
      case 'locked': { const [x, y] = at(e.i); this.fx.push({ kind: 'lock', x, y, t: 0, life: 1.6, text: `Lv${CROPS[e.next].unlock}` }); break; }
      case 'workerUp': {
        const w = f.worker(e.id);
        if (w) { this.burst(w.x * CELL, w.y * CELL - CELL * 0.4, '#ffe066', 10); this.fx.push({ kind: 'text', x: w.x * CELL, y: w.y * CELL - CELL * 0.8, t: 0, life: 1.2, text: `Lv${e.lv}!`, color: '#fff' }); }
        break;
      }
      default:
    }
  }

  burst(x, y, color, n) {
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + Math.random();
      const v = CELL * (0.8 + Math.random());
      this.fx.push({ kind: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - CELL, t: 0, life: 0.5 + Math.random() * 0.3, color });
    }
  }

  draw(ctx, view, dt, drag) {
    this.time += dt;
    const f = this.farm, cam = this.cam, t = this.time;
    const look = LOOKS[tierOf(f.level).key];
    const dpr = view.dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // background
    ctx.fillStyle = look.ground;
    ctx.fillRect(0, 0, view.w, view.h);
    this.drawGroundPattern(ctx, view, look);

    // world transform
    const z = cam.z;
    ctx.setTransform(dpr * z, 0, 0, dpr * z, dpr * (cam.cx - cam.x * z), dpr * (cam.cy - cam.y * z));
    const cols = f.cols, rows = f.rows;
    const [wx0, wy0] = cam.toWorld(0, 0), [wx1, wy1] = cam.toWorld(view.w, view.h);
    const x0 = Math.max(0, Math.floor(wx0 / CELL) - 1), x1 = Math.min(cols - 1, Math.ceil(wx1 / CELL));
    const y0 = Math.max(0, Math.floor(wy0 / CELL) - 1), y1 = Math.min(rows - 1, Math.ceil(wy1 / CELL));

    // the field's border (a fence-like rim in the tier colour)
    ctx.fillStyle = look.edge;
    ctx.beginPath(); ctx.roundRect(-CELL * 0.18, -CELL * 0.18, cols * CELL + CELL * 0.36, rows * CELL + CELL * 0.36, CELL * 0.3); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = CELL * 0.06; ctx.stroke();

    const px = cam.cellPx();
    const simple = px < 16; // very far out: skip details
    const dragStep = drag?.kind === 'crop' ? f.cell(drag.from)?.s : undefined;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = y * cols + x;
        const c = f.save.cells[i];
        const X = x * CELL, Y = y * CELL;
        ctx.fillStyle = c && c.s === -1 && c.w ? look.wet : look.soil;
        if (simple) { ctx.fillRect(X + 2, Y + 2, CELL - 4, CELL - 4); } else {
          ctx.beginPath(); ctx.roundRect(X + 3, Y + 3, CELL - 6, CELL - 6, CELL * 0.18); ctx.fill();
          ctx.fillStyle = c && c.s === -1 && c.w ? look.wet : look.soilIn;
          ctx.beginPath(); ctx.roundRect(X + 7, Y + 6, CELL - 14, CELL - 16, CELL * 0.14); ctx.fill();
        }
        // a crop that matches the one being dragged glows: "merge here!"
        if (dragStep !== undefined && c && c.s === dragStep && i !== drag.from) {
          const can = dragStep < f.cap;
          ctx.strokeStyle = can ? `rgba(255,255,255,${0.6 + 0.4 * Math.sin(t * 8)})` : 'rgba(120,100,140,0.6)';
          ctx.lineWidth = CELL * 0.07;
          ctx.beginPath(); ctx.roundRect(X + 4, Y + 4, CELL - 8, CELL - 8, CELL * 0.18); ctx.stroke();
        }
        if (drag && drag.over === i && i !== drag.from) {
          ctx.fillStyle = drag.ok === 'merge' ? 'rgba(255,255,255,0.55)' : drag.ok === 'locked' ? 'rgba(90,70,110,0.35)' : 'rgba(255,255,255,0.3)';
          ctx.beginPath(); ctx.roundRect(X + 3, Y + 3, CELL - 6, CELL - 6, CELL * 0.18); ctx.fill();
        }
        if (!c || (drag?.kind === 'crop' && drag.from === i && drag.moved)) continue;
        const bump = this.bumps.get(i);
        let sc = 1;
        if (bump !== undefined) {
          const k = (t - bump) / 0.3;
          if (k < 1) sc = 1 + 0.25 * Math.sin(k * Math.PI); else this.bumps.delete(i);
        }
        if (c.s === -1) {
          if (!simple) drawSeed(ctx, c.g, c.w, X + CELL / 2, Y + CELL / 2, CELL * 0.9 * sc);
          else { ctx.fillStyle = '#7ad36a'; ctx.fillRect(X + CELL * 0.4, Y + CELL * 0.4, CELL * 0.2, CELL * 0.2); }
        } else {
          const size = CELL * 0.98 * sc;
          const bob = Math.sin(t * 2 + i) * CELL * 0.015;
          ctx.drawImage(cropSprite(c.s, size * z), X + CELL / 2 - size / 2, Y + CELL / 2 - size / 2 + bob, size, size);
          if (c.s === CROPS.length - 1) this.twinkle(ctx, X + CELL / 2, Y + CELL / 2, t + i);
          if (c.s >= f.cap && !simple && c.s < CROPS.length - 1) {
            // finished for this level: a tiny basket tag says "수확해요"
            ctx.fillStyle = '#ffffff';
            ctx.beginPath(); ctx.arc(X + CELL * 0.8, Y + CELL * 0.2, CELL * 0.11, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#ffb057';
            ctx.beginPath(); ctx.arc(X + CELL * 0.8, Y + CELL * 0.2, CELL * 0.07, 0, Math.PI * 2); ctx.fill();
          }
        }
      }
    }

    // workers (front ones drawn last)
    const ws = [...f.save.workers].sort((a, b) => a.y - b.y);
    for (const w of ws) {
      const s = f.ws.get(w.id);
      const held = drag?.kind === 'worker' && drag.wid === w.id;
      const zzz = !held && f.resting(w);
      const wx = held ? drag.wx : w.x * CELL, wy = held ? drag.wy : w.y * CELL;
      drawWorker(ctx, w.t, w.lv, wx, wy, CELL * 0.78, t + w.id, {
        walking: !zzz && (s?.phase === 'walk' || s?.phase === 'stroll'),
        working: s?.phase === 'work',
        carry: s?.carry,
        held,
        dir: w.dir || 1,
      });
      if (zzz) {
        // resting: little Z's float up and fade
        ctx.font = `900 ${CELL * 0.22}px ui-rounded, system-ui, sans-serif`;
        ctx.textAlign = 'center';
        for (let k = 0; k < 2; k++) {
          const p = (t * 0.6 + k * 0.5 + w.id * 0.37) % 1;
          ctx.globalAlpha = 1 - p;
          ctx.fillStyle = '#6b5a8a';
          ctx.fillText('z', wx + CELL * (0.25 + p * 0.2), wy - CELL * (0.8 + p * 0.45));
        }
        ctx.globalAlpha = 1;
      }
      if (drag?.kind === 'worker' && !held && drag.target === w.id) {
        ctx.strokeStyle = '#fff'; ctx.lineWidth = CELL * 0.06;
        ctx.beginPath(); ctx.arc(w.x * CELL, w.y * CELL - CELL * 0.35, CELL * 0.45, 0, Math.PI * 2); ctx.stroke();
      }
    }

    // the crop in the player's finger
    if (drag?.kind === 'crop' && drag.moved) {
      const c = f.cell(drag.from);
      if (c) {
        const size = CELL * 1.15;
        if (c.s >= 0) ctx.drawImage(cropSprite(c.s, size * z), drag.wx - size / 2, drag.wy - size / 2 - CELL * 0.25, size, size);
        else drawSeed(ctx, c.g, c.w, drag.wx, drag.wy - CELL * 0.25, size);
      }
    }

    this.drawFx(ctx, dt, z);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  twinkle(ctx, x, y, t) {
    for (let k = 0; k < 3; k++) {
      const a = t * 1.5 + (k * Math.PI * 2) / 3;
      const r = CELL * 0.42;
      const s = CELL * 0.06 * (0.6 + 0.4 * Math.sin(t * 5 + k));
      star(ctx, x + Math.cos(a) * r, y + Math.sin(a) * r * 0.8, s, '#fff6b0');
    }
  }

  drawGroundPattern(ctx, view, look) {
    // soft dots that move with the camera, like flowers in the grass
    const cam = this.cam;
    const step = 90;
    const ox = ((-cam.x * cam.z * 0.5) % step + step) % step, oy = ((-cam.y * cam.z * 0.5) % step + step) % step;
    ctx.fillStyle = look.dots;
    for (let y = -step; y < view.h + step; y += step) {
      for (let x = -step; x < view.w + step; x += step) {
        const k = ((x / step) | 0) + ((y / step) | 0);
        ctx.beginPath();
        ctx.arc(x + ox + (k % 2) * 40, y + oy, 9, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  drawFx(ctx, dt, z) {
    const keep = [];
    for (const e of this.fx) {
      e.t += dt;
      if (e.t >= e.life) continue;
      keep.push(e);
      const k = e.t / e.life;
      if (e.kind === 'spark') {
        e.x += e.vx * dt; e.y += e.vy * dt; e.vy += CELL * 4 * dt;
        ctx.globalAlpha = 1 - k;
        star(ctx, e.x, e.y, CELL * 0.07, e.color);
        ctx.globalAlpha = 1;
      } else if (e.kind === 'ring') {
        ctx.strokeStyle = e.gold ? `rgba(255,210,63,${1 - k})` : `rgba(255,255,255,${1 - k})`;
        ctx.lineWidth = CELL * 0.08 * (1 - k) + 1;
        ctx.beginPath(); ctx.arc(e.x, e.y, CELL * (0.3 + k * (e.gold ? 1.4 : 0.6)), 0, Math.PI * 2); ctx.stroke();
      } else if (e.kind === 'drops') {
        ctx.fillStyle = `rgba(90,184,255,${1 - k})`;
        for (let d = 0; d < 4; d++) { ctx.beginPath(); ctx.arc(e.x + (d - 1.5) * CELL * 0.14, e.y - CELL * 0.35 + k * CELL * 0.35 + (d % 2) * 6, CELL * 0.04, 0, Math.PI * 2); ctx.fill(); }
      } else if (e.kind === 'text' || e.kind === 'lock') {
        // text stays a readable size whatever the zoom
        const fs = (e.big ? 26 : e.small ? 15 : 20) / z;
        ctx.font = `900 ${fs}px ui-rounded, "Arial Rounded MT Bold", "Apple SD Gothic Neo", system-ui, sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        const y = e.y - k * CELL * 0.8;
        ctx.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1;
        const label = e.kind === 'lock' ? `🔒 ${e.text}` : e.text;
        ctx.lineWidth = 5 / z; ctx.strokeStyle = INK; ctx.lineJoin = 'round';
        ctx.strokeText(label, e.x, y);
        ctx.fillStyle = e.color || '#fff';
        ctx.fillText(label, e.x, y);
        ctx.globalAlpha = 1;
      }
    }
    this.fx = keep;
  }

  // Which cell / worker is under a screen point.
  cellAt(sx, sy) {
    const [wx, wy] = this.cam.toWorld(sx, sy);
    const x = Math.floor(wx / CELL), y = Math.floor(wy / CELL);
    return this.farm.idx(x, y);
  }

  workerAt(sx, sy, exceptId = null) {
    const [wx, wy] = this.cam.toWorld(sx, sy);
    let best = null, bd = Infinity;
    const r = Math.max(CELL * 0.45, 22 / this.cam.z);
    for (const w of this.farm.save.workers) {
      if (w.id === exceptId) continue;
      const dx = w.x * CELL - wx, dy = w.y * CELL - CELL * 0.4 - wy;
      const d = Math.hypot(dx, dy);
      if (d < r && d < bd) { bd = d; best = w; }
    }
    return best;
  }

  cellCenter(i) {
    const [x, y] = this.farm.xy(i);
    return this.cam.toScreen(x * CELL + CELL / 2, y * CELL + CELL / 2);
  }
}

function star(ctx, x, y, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4, rr = k % 2 ? r * 0.4 : r;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
}
