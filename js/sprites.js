// Sticker-style drawings: chunky flat shapes with a thick white rim and a soft dark outline,
// cute faces (dot eyes, blush), seen from the front. Crops are drawn once per size into a
// small canvas and reused, so a big zoomed-out farm stays fast.
// Every function draws around a centre (cx, cy) inside a box `s` pixels wide.

const INK = '#5b4a63'; // soft outline (plum, not black)
const RIM = '#ffffff';
const BLUSH = 'rgba(255,120,140,0.55)';

// Fill a path as a sticker: white rim outside, flat fill, thin ink line.
function sticker(ctx, s, path, fill, { rim = true, line = true } = {}) {
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (rim) {
    path(); ctx.strokeStyle = RIM; ctx.lineWidth = s * 0.11; ctx.stroke();
  }
  path(); ctx.fillStyle = fill; ctx.fill();
  if (line) { ctx.strokeStyle = INK; ctx.lineWidth = Math.max(1, s * 0.03); ctx.stroke(); }
}

function shine(ctx, x, y, rx, ry, rot = -0.5, a = 0.55) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(255,255,255,${a})`;
  ctx.fill();
}

// Two dot eyes, a little smile and pink cheeks.
export function face(ctx, x, y, s, { mood = 'smile', eye = INK } = {}) {
  const e = s * 0.075, gap = s * 0.13;
  ctx.fillStyle = eye;
  if (mood === 'happy') {
    // closed happy eyes ^ ^
    ctx.strokeStyle = eye; ctx.lineWidth = Math.max(1, s * 0.035); ctx.lineCap = 'round';
    for (const d of [-1, 1]) { ctx.beginPath(); ctx.arc(x + d * gap, y + e * 0.4, e, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke(); }
  } else {
    for (const d of [-1, 1]) {
      ctx.beginPath(); ctx.ellipse(x + d * gap, y, e * 0.75, e, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x + d * gap + e * 0.25, y - e * 0.35, e * 0.3, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); ctx.fillStyle = eye;
    }
  }
  ctx.beginPath();
  ctx.arc(x, y + s * 0.06, s * 0.055, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.strokeStyle = eye; ctx.lineWidth = Math.max(1, s * 0.03); ctx.lineCap = 'round'; ctx.stroke();
  ctx.fillStyle = BLUSH;
  for (const d of [-1, 1]) { ctx.beginPath(); ctx.ellipse(x + d * gap * 1.65, y + s * 0.07, s * 0.06, s * 0.035, 0, 0, Math.PI * 2); ctx.fill(); }
}

function leaf(ctx, s, x, y, len, wid, rot, fill = '#6cc16a') {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  sticker(ctx, s, () => { ctx.beginPath(); ctx.ellipse(0, -len / 2, wid, len / 2, 0, 0, Math.PI * 2); }, fill);
  ctx.restore();
}

// ---- crops --------------------------------------------------------------------------------
// Each draws at (0, 0) in a box s wide (the cell is a bit bigger).
const CROP_DRAW = [
  // 0 벼: a bundle of stalks whose heavy golden ears droop to both sides
  (ctx, s) => {
    const ear = (dir, lift) => {
      // a curved stalk ending in a chain of grains
      ctx.save();
      ctx.scale(dir, 1);
      ctx.strokeStyle = RIM; ctx.lineWidth = s * 0.11; ctx.lineCap = 'round';
      const path = () => { ctx.beginPath(); ctx.moveTo(0, s * 0.05); ctx.quadraticCurveTo(s * 0.05, -s * (0.32 + lift), s * 0.3, -s * (0.12 + lift)); };
      path(); ctx.stroke();
      ctx.strokeStyle = '#c9a23a'; ctx.lineWidth = s * 0.035; path(); ctx.stroke();
      for (let k = 0; k < 4; k++) {
        const tt = 0.45 + k * 0.17;
        const x = 2 * (1 - tt) * tt * s * 0.05 + tt * tt * s * 0.3, y = (1 - tt) ** 2 * s * 0.05 + 2 * (1 - tt) * tt * -s * (0.32 + lift) + tt * tt * -s * (0.12 + lift);
        sticker(ctx, s, () => { ctx.beginPath(); ctx.ellipse(x, y, s * 0.05, s * 0.075, 0.9, 0, Math.PI * 2); }, '#f7d258', { rim: false });
      }
      ctx.restore();
    };
    ear(-1, 0.08); ear(1, 0.08); ear(-1, -0.06); ear(1, -0.06);
    sticker(ctx, s, () => { ctx.beginPath(); ctx.moveTo(-s * 0.06, -s * 0.38); ctx.quadraticCurveTo(0, -s * 0.5, s * 0.06, -s * 0.38); ctx.lineTo(s * 0.04, -s * 0.1); ctx.lineTo(-s * 0.04, -s * 0.1); ctx.closePath(); }, '#f7d258');
    // the bundle
    sticker(ctx, s, () => { ctx.beginPath(); ctx.moveTo(-s * 0.13, -s * 0.02); ctx.lineTo(s * 0.13, -s * 0.02); ctx.lineTo(s * 0.2, s * 0.4); ctx.lineTo(-s * 0.2, s * 0.4); ctx.closePath(); }, '#e9c460');
    ctx.strokeStyle = '#cfa640'; ctx.lineWidth = s * 0.02;
    for (const x of [-0.08, 0, 0.08]) { ctx.beginPath(); ctx.moveTo(x * s, s * 0.0); ctx.lineTo(x * 1.5 * s, s * 0.38); ctx.stroke(); }
    ctx.fillStyle = '#ef6b6b'; ctx.beginPath(); ctx.roundRect(-s * 0.17, s * 0.08, s * 0.34, s * 0.07, s * 0.03); ctx.fill();
    face(ctx, 0, s * 0.25, s * 0.85);
  },
  // 1 당근
  (ctx, s) => {
    leaf(ctx, s, -s * 0.07, -s * 0.2, s * 0.26, s * 0.06, -0.5);
    leaf(ctx, s, s * 0.07, -s * 0.2, s * 0.26, s * 0.06, 0.5);
    leaf(ctx, s, 0, -s * 0.22, s * 0.3, s * 0.065, 0);
    sticker(ctx, s, () => {
      ctx.beginPath();
      ctx.moveTo(-s * 0.25, -s * 0.18);
      ctx.quadraticCurveTo(0, -s * 0.3, s * 0.25, -s * 0.18);
      ctx.quadraticCurveTo(s * 0.12, s * 0.25, 0, s * 0.42);
      ctx.quadraticCurveTo(-s * 0.12, s * 0.25, -s * 0.25, -s * 0.18);
      ctx.closePath();
    }, '#ff9a3c');
    ctx.strokeStyle = '#e07a22'; ctx.lineWidth = s * 0.025;
    for (const y of [0.12, 0.24]) { ctx.beginPath(); ctx.moveTo(-s * 0.09, y * s); ctx.lineTo(-s * 0.02, y * s); ctx.stroke(); }
    shine(ctx, -s * 0.13, -s * 0.12, s * 0.05, s * 0.03);
    face(ctx, 0, -s * 0.04, s * 0.9);
  },
  // 2 토마토
  (ctx, s) => {
    sticker(ctx, s, () => { ctx.beginPath(); ctx.ellipse(0, s * 0.05, s * 0.34, s * 0.3, 0, 0, Math.PI * 2); }, '#ff5f5f');
    shine(ctx, -s * 0.16, -s * 0.07, s * 0.08, s * 0.05);
    sticker(ctx, s, () => {
      ctx.beginPath();
      for (let k = 0; k < 10; k++) {
        const a = -Math.PI / 2 + (k * Math.PI) / 5, r = k % 2 ? s * 0.06 : s * 0.16;
        ctx.lineTo(Math.cos(a) * r, -s * 0.22 + Math.sin(a) * r * 0.6);
      }
      ctx.closePath();
    }, '#5cb85c', { rim: false });
    face(ctx, 0, s * 0.08, s);
  },
  // 3 옥수수
  (ctx, s) => {
    sticker(ctx, s, () => { ctx.beginPath(); ctx.ellipse(0, -s * 0.04, s * 0.18, s * 0.36, 0, 0, Math.PI * 2); }, '#ffd84d');
    ctx.fillStyle = '#f2bd2c';
    for (let y = -0.32; y < 0.3; y += 0.09) for (const x of [-0.08, 0, 0.08]) { ctx.beginPath(); ctx.arc(x * s, y * s, s * 0.022, 0, Math.PI * 2); ctx.fill(); }
    leaf(ctx, s, -s * 0.1, s * 0.4, s * 0.48, s * 0.11, -0.35, '#7ccf6b');
    leaf(ctx, s, s * 0.1, s * 0.4, s * 0.48, s * 0.11, 0.35, '#7ccf6b');
    face(ctx, 0, -s * 0.06, s * 0.85);
  },
  // 4 콩: a pod with three peas
  (ctx, s) => {
    ctx.save(); ctx.rotate(-0.35);
    sticker(ctx, s, () => { ctx.beginPath(); ctx.ellipse(0, 0, s * 0.4, s * 0.19, 0, 0, Math.PI * 2); }, '#7fd36b');
    for (const x of [-0.2, 0, 0.2]) sticker(ctx, s, () => { ctx.beginPath(); ctx.arc(x * s, 0, s * 0.11, 0, Math.PI * 2); }, '#b6ec8c', { rim: false });
    ctx.restore();
    face(ctx, 0, 0, s * 0.7);
  },
  // 5 감자
  (ctx, s) => {
    sticker(ctx, s, () => {
      ctx.beginPath();
      ctx.moveTo(-s * 0.34, 0);
      ctx.bezierCurveTo(-s * 0.36, -s * 0.3, s * 0.2, -s * 0.34, s * 0.34, -s * 0.08);
      ctx.bezierCurveTo(s * 0.42, s * 0.18, s * 0.1, s * 0.33, -s * 0.12, s * 0.28);
      ctx.bezierCurveTo(-s * 0.3, s * 0.25, -s * 0.33, s * 0.12, -s * 0.34, 0);
      ctx.closePath();
    }, '#d9a86a');
    ctx.fillStyle = '#b98547';
    for (const [x, y] of [[-0.22, -0.1], [0.22, 0.1], [0.05, 0.22], [0.2, -0.15]]) { ctx.beginPath(); ctx.arc(x * s, y * s, s * 0.022, 0, Math.PI * 2); ctx.fill(); }
    shine(ctx, -s * 0.15, -s * 0.15, s * 0.07, s * 0.035);
    face(ctx, 0, 0, s);
  },
  // 6 고구마
  (ctx, s) => {
    ctx.save(); ctx.rotate(0.45);
    sticker(ctx, s, () => {
      ctx.beginPath();
      ctx.moveTo(-s * 0.44, 0);
      ctx.quadraticCurveTo(-s * 0.2, -s * 0.24, s * 0.1, -s * 0.22);
      ctx.quadraticCurveTo(s * 0.4, -s * 0.14, s * 0.44, 0);
      ctx.quadraticCurveTo(s * 0.4, s * 0.14, s * 0.1, s * 0.22);
      ctx.quadraticCurveTo(-s * 0.2, s * 0.24, -s * 0.44, 0);
      ctx.closePath();
    }, '#d65a8a');
    shine(ctx, -s * 0.1, -s * 0.1, s * 0.12, s * 0.035, 0);
    ctx.restore();
    face(ctx, 0, 0, s * 0.9);
  },
  // 7 가지
  (ctx, s) => {
    sticker(ctx, s, () => {
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.22);
      ctx.bezierCurveTo(s * 0.2, -s * 0.22, s * 0.12, 0, s * 0.3, s * 0.2);
      ctx.bezierCurveTo(s * 0.4, s * 0.42, -s * 0.4, s * 0.42, -s * 0.3, s * 0.2);
      ctx.bezierCurveTo(-s * 0.12, 0, -s * 0.2, -s * 0.22, 0, -s * 0.22);
      ctx.closePath();
    }, '#8e5bd6');
    shine(ctx, -s * 0.14, s * 0.12, s * 0.05, s * 0.09, 0.3);
    sticker(ctx, s, () => {
      ctx.beginPath();
      ctx.moveTo(-s * 0.15, -s * 0.16);
      ctx.quadraticCurveTo(0, -s * 0.32, s * 0.15, -s * 0.16);
      ctx.quadraticCurveTo(0, -s * 0.08, -s * 0.15, -s * 0.16);
      ctx.closePath();
    }, '#5cb85c', { rim: false });
    ctx.fillStyle = '#5cb85c'; ctx.fillRect(-s * 0.025, -s * 0.4, s * 0.05, s * 0.16);
    face(ctx, 0, s * 0.17, s * 0.95, { eye: '#fff' });
  },
  // 8 오이
  (ctx, s) => {
    ctx.save(); ctx.rotate(-0.6);
    sticker(ctx, s, () => { ctx.beginPath(); ctx.roundRect(-s * 0.44, -s * 0.15, s * 0.88, s * 0.3, s * 0.15); }, '#58b85a');
    ctx.fillStyle = '#8ee07c';
    for (let x = -0.32; x <= 0.32; x += 0.16) for (const y of [-0.07, 0.07]) { ctx.beginPath(); ctx.arc((x + (y > 0 ? 0.08 : 0)) * s, y * s, s * 0.02, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = '#ffe066'; ctx.beginPath(); ctx.arc(s * 0.44, 0, s * 0.06, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    face(ctx, 0, 0, s * 0.85);
  },
  // 9 배추
  (ctx, s) => {
    sticker(ctx, s, () => { ctx.beginPath(); ctx.ellipse(0, s * 0.05, s * 0.37, s * 0.34, 0, 0, Math.PI * 2); }, '#bfeaa0');
    for (const [x, r] of [[-0.2, -0.4], [0.2, 0.4]]) leaf(ctx, s, x * s, s * 0.3, s * 0.55, s * 0.17, r, '#79c95e');
    sticker(ctx, s, () => { ctx.beginPath(); ctx.ellipse(0, s * 0.14, s * 0.2, s * 0.22, 0, 0, Math.PI * 2); }, '#f4fbe8', { rim: false });
    ctx.strokeStyle = '#9fd884'; ctx.lineWidth = s * 0.02;
    ctx.beginPath(); ctx.moveTo(0, s * 0.33); ctx.lineTo(0, -s * 0.2); ctx.stroke();
    face(ctx, 0, s * 0.1, s * 0.85);
  },
  // 10 고추
  (ctx, s) => {
    sticker(ctx, s, () => {
      ctx.beginPath();
      ctx.moveTo(-s * 0.2, -s * 0.22);
      ctx.bezierCurveTo(s * 0.2, -s * 0.3, s * 0.35, -s * 0.1, s * 0.32, s * 0.12);
      ctx.bezierCurveTo(s * 0.3, s * 0.32, s * 0.12, s * 0.42, -s * 0.02, s * 0.4);
      ctx.bezierCurveTo(s * 0.12, s * 0.3, s * 0.1, 0, -s * 0.24, -s * 0.06);
      ctx.closePath();
    }, '#ef3b3b');
    shine(ctx, s * 0.12, -s * 0.12, s * 0.08, s * 0.035, 0.2);
    sticker(ctx, s, () => { ctx.beginPath(); ctx.ellipse(-s * 0.24, -s * 0.15, s * 0.08, s * 0.1, 0.5, 0, Math.PI * 2); }, '#5cb85c', { rim: false });
    ctx.strokeStyle = '#4a9a48'; ctx.lineWidth = s * 0.05; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-s * 0.27, -s * 0.2); ctx.quadraticCurveTo(-s * 0.36, -s * 0.34, -s * 0.24, -s * 0.4); ctx.stroke();
    face(ctx, s * 0.1, s * 0.02, s * 0.8);
  },
  // 11 황금채소: a shining golden turnip with a crown of leaves
  (ctx, s) => {
    for (const r of [-0.6, 0, 0.6]) leaf(ctx, s, 0, -s * 0.12, s * 0.3, s * 0.08, r, '#f6c945');
    const g = ctx.createRadialGradient(-s * 0.12, -s * 0.05, s * 0.03, 0, s * 0.05, s * 0.38);
    g.addColorStop(0, '#fff6b0'); g.addColorStop(0.5, '#ffd23f'); g.addColorStop(1, '#e09a12');
    sticker(ctx, s, () => {
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.18);
      ctx.bezierCurveTo(s * 0.42, -s * 0.18, s * 0.42, s * 0.28, 0, s * 0.42);
      ctx.bezierCurveTo(-s * 0.42, s * 0.28, -s * 0.42, -s * 0.18, 0, -s * 0.18);
      ctx.closePath();
    }, g);
    shine(ctx, -s * 0.14, s * 0.02, s * 0.06, s * 0.1, 0.3, 0.7);
    face(ctx, 0, s * 0.1, s, { mood: 'happy' });
  },
];

const cache = new Map();
// A crop picture `px` wide (rounded up to a few sizes so the cache stays small).
export function cropSprite(step, px) {
  const size = px <= 24 ? 24 : px <= 40 ? 40 : px <= 64 ? 64 : px <= 96 ? 96 : 140;
  const key = `${step}:${size}`;
  let c = cache.get(key);
  if (!c) {
    c = document.createElement('canvas');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = c.height = Math.ceil(size * dpr);
    const g = c.getContext('2d');
    g.scale(dpr, dpr);
    g.translate(size / 2, size / 2);
    CROP_DRAW[step](g, size * 0.78);
    cache.set(key, c);
  }
  return c;
}

export function drawCrop(ctx, step, cx, cy, px, { bob = 0, alpha = 1 } = {}) {
  const img = cropSprite(step, px);
  ctx.globalAlpha = alpha;
  ctx.drawImage(img, cx - px / 2, cy - px / 2 + bob, px, px);
  ctx.globalAlpha = 1;
}

// Direct drawing (no cache) for the icon tool and big pictures in menus.
export function drawCropDirect(ctx, step, cx, cy, s) {
  ctx.save();
  ctx.translate(cx, cy);
  CROP_DRAW[step](ctx, s);
  ctx.restore();
}

// ---- seeds ----------------------------------------------------------------------------------
// g: growth 0..1. A seed peeks out, then a sprout, then a bud.
export function drawSeed(ctx, g, watered, cx, cy, s) {
  ctx.save();
  ctx.translate(cx, cy);
  sticker(ctx, s, () => { ctx.beginPath(); ctx.ellipse(0, s * 0.18, s * 0.26, s * 0.12, 0, 0, Math.PI * 2); }, watered ? '#8a5a3c' : '#a8744c', { rim: false });
  if (g < 0.34) {
    sticker(ctx, s, () => { ctx.beginPath(); ctx.ellipse(0, s * 0.1, s * 0.08, s * 0.1, 0.3, 0, Math.PI * 2); }, '#f3d9a0');
  } else {
    const h = g < 0.67 ? 0.22 : 0.36;
    ctx.strokeStyle = '#4fa64c'; ctx.lineWidth = s * 0.05; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, s * 0.16); ctx.lineTo(0, s * (0.16 - h)); ctx.stroke();
    leaf(ctx, s, 0, s * (0.16 - h * 0.7), s * h * 0.75, s * 0.07, -1.0, '#7ad36a');
    leaf(ctx, s, 0, s * (0.16 - h * 0.7), s * h * 0.75, s * 0.07, 1.0, '#7ad36a');
    if (g >= 0.67) sticker(ctx, s, () => { ctx.beginPath(); ctx.arc(0, -s * 0.22, s * 0.08, 0, Math.PI * 2); }, '#f5d76e');
  }
  // growth ring
  ctx.beginPath();
  ctx.arc(s * 0.3, -s * 0.3, s * 0.09, -Math.PI / 2, -Math.PI / 2 + g * Math.PI * 2);
  ctx.strokeStyle = '#59c35a'; ctx.lineWidth = s * 0.045; ctx.stroke();
  if (watered) {
    // a small blue drop: "watered"
    sticker(ctx, s, () => {
      ctx.beginPath();
      ctx.moveTo(-s * 0.3, -s * 0.38);
      ctx.quadraticCurveTo(-s * 0.22, -s * 0.26, -s * 0.3, -s * 0.22);
      ctx.quadraticCurveTo(-s * 0.38, -s * 0.26, -s * 0.3, -s * 0.38);
      ctx.closePath();
    }, '#5ab8ff');
  }
  ctx.restore();
}

// ---- workers --------------------------------------------------------------------------------
const WORKER_LOOK = {
  planter: { shirt: '#7fcf6a', hat: 'cap', hatCol: '#4caf50' },
  waterer: { shirt: '#6cc3ff', hat: 'rain', hatCol: '#ffd84d' },
  harvester: { shirt: '#ffb057', hat: 'straw', hatCol: '#f2d27a' },
  merger: { shirt: '#c08cff', hat: 'band', hatCol: '#ff7aa8' },
};

// A big-headed little farmer (or a robot) standing on (x, y) = feet, s = height in px.
export function drawWorker(ctx, type, lv, x, y, s, t, { walking = false, working = false, carry = null, held = false, dir = 1 } = {}) {
  ctx.save();
  ctx.translate(x, y);
  const hop = walking ? Math.abs(Math.sin(t * 10)) * s * 0.06 : working ? Math.abs(Math.sin(t * 14)) * s * 0.04 : 0;
  if (held) ctx.translate(0, -s * 0.15);
  // shadow
  ctx.beginPath(); ctx.ellipse(0, 0, s * 0.24, s * 0.07, 0, 0, Math.PI * 2); ctx.fillStyle = 'rgba(60,40,70,0.22)'; ctx.fill();
  ctx.translate(0, -hop);
  if (type === 'robot') drawRobot(ctx, s, t, walking);
  else drawFarmer(ctx, type, s, t, walking, working, dir);
  if (carry) {
    const cy = -s * 1.12;
    drawCrop(ctx, carry.s, 0, cy, s * 0.55);
  }
  // level badge
  ctx.translate(s * 0.26, -s * 0.92);
  sticker(ctx, s, () => { ctx.beginPath(); ctx.arc(0, 0, s * 0.12, 0, Math.PI * 2); }, lv >= 10 ? '#ffcf3f' : '#fff');
  ctx.fillStyle = INK;
  ctx.font = `800 ${Math.round(s * 0.15)}px ui-rounded, "Arial Rounded MT Bold", system-ui, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(lv, 0, s * 0.01);
  ctx.restore();
}

function drawFarmer(ctx, type, s, t, walking, working, dir) {
  const L = WORKER_LOOK[type];
  const step = walking ? Math.sin(t * 10) * s * 0.05 : 0;
  // legs
  ctx.fillStyle = '#6b5a8a';
  ctx.beginPath(); ctx.roundRect(-s * 0.13, -s * 0.16 + step, s * 0.1, s * 0.16 - step, s * 0.04); ctx.fill();
  ctx.beginPath(); ctx.roundRect(s * 0.03, -s * 0.16 - step, s * 0.1, s * 0.16 + step, s * 0.04); ctx.fill();
  // body
  sticker(ctx, s, () => { ctx.beginPath(); ctx.roundRect(-s * 0.19, -s * 0.42, s * 0.38, s * 0.3, s * 0.12); }, L.shirt);
  // arms (waving while working)
  const wave = working ? Math.sin(t * 14) * 0.5 : walking ? Math.sin(t * 10) * 0.25 : 0;
  for (const d of [-1, 1]) {
    ctx.save();
    ctx.translate(d * s * 0.18, -s * 0.36);
    ctx.rotate(d * (0.5 + (d > 0 ? wave : -wave)));
    sticker(ctx, s, () => { ctx.beginPath(); ctx.roundRect(-s * 0.045, 0, s * 0.09, s * 0.17, s * 0.045); }, '#ffd9b8', { rim: false });
    ctx.restore();
  }
  // tool
  if (type === 'waterer') {
    ctx.save(); ctx.translate(dir * s * 0.28, -s * 0.24); ctx.scale(dir, 1);
    sticker(ctx, s, () => { ctx.beginPath(); ctx.roundRect(-s * 0.08, -s * 0.07, s * 0.16, s * 0.13, s * 0.03); }, '#4aa8f0');
    ctx.strokeStyle = '#4aa8f0'; ctx.lineWidth = s * 0.035; ctx.beginPath(); ctx.moveTo(s * 0.07, -s * 0.02); ctx.lineTo(s * 0.17, -s * 0.1); ctx.stroke();
    ctx.restore();
  } else if (type === 'planter') {
    ctx.save(); ctx.translate(dir * s * 0.27, -s * 0.22);
    sticker(ctx, s, () => { ctx.beginPath(); ctx.ellipse(0, 0, s * 0.08, s * 0.09, 0, 0, Math.PI * 2); }, '#d9b07a');
    ctx.restore();
  } else if (type === 'harvester') {
    ctx.save(); ctx.translate(dir * s * 0.28, -s * 0.22);
    sticker(ctx, s, () => { ctx.beginPath(); ctx.roundRect(-s * 0.1, -s * 0.05, s * 0.2, s * 0.11, s * 0.04); }, '#c98d4a');
    ctx.restore();
  }
  // head
  sticker(ctx, s, () => { ctx.beginPath(); ctx.arc(0, -s * 0.66, s * 0.25, 0, Math.PI * 2); }, '#ffe1c4');
  face(ctx, 0, -s * 0.62, s * 0.9);
  // hat
  if (L.hat === 'straw') {
    sticker(ctx, s, () => { ctx.beginPath(); ctx.ellipse(0, -s * 0.8, s * 0.36, s * 0.08, 0, 0, Math.PI * 2); }, L.hatCol);
    sticker(ctx, s, () => { ctx.beginPath(); ctx.ellipse(0, -s * 0.86, s * 0.18, s * 0.11, 0, Math.PI, 0); ctx.closePath(); }, L.hatCol, { rim: false });
    ctx.fillStyle = '#ef6b6b'; ctx.fillRect(-s * 0.18, -s * 0.84, s * 0.36, s * 0.035);
  } else if (L.hat === 'cap') {
    sticker(ctx, s, () => { ctx.beginPath(); ctx.arc(0, -s * 0.76, s * 0.22, Math.PI, 0); ctx.closePath(); }, L.hatCol);
    sticker(ctx, s, () => { ctx.beginPath(); ctx.ellipse(s * 0.14, -s * 0.76, s * 0.16, s * 0.045, 0, 0, Math.PI * 2); }, L.hatCol, { rim: false });
  } else if (L.hat === 'rain') {
    sticker(ctx, s, () => {
      ctx.beginPath();
      ctx.moveTo(-s * 0.32, -s * 0.74);
      ctx.quadraticCurveTo(0, -s * 1.08, s * 0.32, -s * 0.74);
      ctx.closePath();
    }, L.hatCol);
  } else {
    sticker(ctx, s, () => { ctx.beginPath(); ctx.roundRect(-s * 0.25, -s * 0.84, s * 0.5, s * 0.1, s * 0.05); }, L.hatCol);
    ctx.fillStyle = L.hatCol; ctx.beginPath(); ctx.arc(s * 0.27, -s * 0.78, s * 0.05, 0, Math.PI * 2); ctx.fill();
  }
}

function drawRobot(ctx, s, t, walking) {
  // wheels
  ctx.fillStyle = '#6b5a8a';
  for (const d of [-1, 1]) { ctx.beginPath(); ctx.arc(d * s * 0.12, -s * 0.06, s * 0.07, 0, Math.PI * 2); ctx.fill(); }
  sticker(ctx, s, () => { ctx.beginPath(); ctx.roundRect(-s * 0.2, -s * 0.42, s * 0.4, s * 0.32, s * 0.08); }, '#a9e4e6');
  ctx.fillStyle = '#ff7aa8'; ctx.beginPath(); ctx.arc(0, -s * 0.27, s * 0.05, 0, Math.PI * 2); ctx.fill();
  // head: a screen with a face
  sticker(ctx, s, () => { ctx.beginPath(); ctx.roundRect(-s * 0.27, -s * 0.9, s * 0.54, s * 0.44, s * 0.12); }, '#d6f3f4');
  ctx.fillStyle = '#35506a'; ctx.beginPath(); ctx.roundRect(-s * 0.2, -s * 0.83, s * 0.4, s * 0.3, s * 0.08); ctx.fill();
  face(ctx, 0, -s * 0.69, s * 0.8, { eye: '#7ff2c8', mood: walking ? 'smile' : 'happy' });
  // antenna with a blinking light
  ctx.strokeStyle = INK; ctx.lineWidth = s * 0.025;
  ctx.beginPath(); ctx.moveTo(0, -s * 0.9); ctx.lineTo(0, -s * 1.0); ctx.stroke();
  ctx.fillStyle = Math.sin(t * 6) > 0 ? '#ffde59' : '#ff8a5b';
  ctx.beginPath(); ctx.arc(0, -s * 1.02, s * 0.045, 0, Math.PI * 2); ctx.fill();
}

// Small pictures for buttons and the shop (a worker standing in a box s high).
export function workerIcon(type, s = 64, lv = 1) {
  const c = document.createElement('canvas');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  c.width = c.height = Math.ceil(s * dpr);
  const g = c.getContext('2d');
  g.scale(dpr, dpr);
  drawWorker(g, type, lv, s / 2, s * 0.95, s * 0.78, 0);
  return c;
}

export function cropIcon(step, s = 48) {
  const c = document.createElement('canvas');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  c.width = c.height = Math.ceil(s * dpr);
  const g = c.getContext('2d');
  g.scale(dpr, dpr);
  drawCropDirect(g, step, s / 2, s / 2, s * 0.78);
  return c;
}

export { INK };
