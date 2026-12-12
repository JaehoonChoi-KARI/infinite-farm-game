// Every balance number (values, times, unlock levels) and growth formula lives here.
// The farm rules (farm.js), the bot and the balance tool all read these, so a change here
// is measured the same way it is played.

export const VERSION = '1.0.2';
export const GAME_KEY = 'infarm'; // localStorage prefix: infarm.slot.1 … infarm.prefs

// ---- crops ----------------------------------------------------------------------------
// Two of the same crop merge into the next one. Each step is worth about 2.5x the one
// before, so merging always pays more than selling the pair (kid's plan doubled, which
// would make merging pointless). 황금채소: the jackpot at the end of the chain (kid's 10억).
export const CROPS = [
  { key: 'rice', name: '벼', value: 1_000, unlock: 1 },
  { key: 'carrot', name: '당근', value: 2_500, unlock: 1 },
  { key: 'tomato', name: '토마토', value: 6_300, unlock: 2 },
  { key: 'corn', name: '옥수수', value: 16_000, unlock: 4 },
  { key: 'bean', name: '콩', value: 39_000, unlock: 6 },
  { key: 'potato', name: '감자', value: 98_000, unlock: 9 },
  { key: 'sweetpotato', name: '고구마', value: 240_000, unlock: 12 },
  { key: 'eggplant', name: '가지', value: 610_000, unlock: 15 },
  { key: 'cucumber', name: '오이', value: 1_500_000, unlock: 20 },
  { key: 'cabbage', name: '배추', value: 3_800_000, unlock: 25 },
  { key: 'pepper', name: '고추', value: 9_500_000, unlock: 32 },
  { key: 'gold', name: '황금채소', value: 1_000_000_000, unlock: 50 },
];
export const GOLD_STEP = CROPS.length - 1;

// The highest crop step this farm level can make. Merging past it shows a lock.
export function maxStep(level) {
  let s = 0;
  for (let i = 0; i < CROPS.length; i++) if (level >= CROPS[i].unlock) s = i;
  return s;
}

// ---- seeds and growing ------------------------------------------------------------------
export const SEED_COST = 300; // one seed; a ripe 벼 sells for 1,000
export const GROW_SEC = 8; // seed → 벼 without water
export const WATER_SPEED = 3; // a watered seed grows this many times faster
export const GREENHOUSE_LEVEL = 10; // 비닐하우스: everything grows faster from here
export const GREENHOUSE_SPEED = 1.5;
export const growSpeed = level => (level >= GREENHOUSE_LEVEL ? GREENHOUSE_SPEED : 1);

// ---- farm levels --------------------------------------------------------------------------
export const TIERS = [
  { key: 'garden', name: '텃밭', from: 1 },
  { key: 'greenhouse', name: '비닐하우스', from: 10 },
  { key: 'silver', name: '실버농장', from: 20 },
  { key: 'gold', name: '골드농장', from: 50 },
  { key: 'smart', name: '스마트팜', from: 150 },
];
export const SMART_LEVEL = 150;
export function tierOf(level) {
  let t = TIERS[0];
  for (const x of TIERS) if (level >= x.from) t = x;
  return t;
}

// Cost of going from `level` to level+1: anchor costs every few levels, filled in between on a
// smooth curve. The anchors come from tools/balance.html?calib=4, which measures the bot's
// income at each level and sets cost = income × LEVEL_MINUTES, so 스마트팜 (Lv150) takes
// about 5 hours of play (user, 3차). Past the last anchor costs grow COST_GROWTH_AFTER a level.
export const PACE = 1.1; // 5차: the user found v1.0.1 fast; everything takes 10% longer
export const LEVEL_MINUTES = L => PACE * ( // target play time for one level, in minutes
  L < 10 ? 1 + (L - 1) * 0.28 // 텃밭: quick first levels (about 22 min in all)
    : L < 20 ? 3 // 비닐하우스: 33 min
      : L < 50 ? 3.2 // 실버농장: about 105 min
        : L < 150 ? 1.7 // 골드농장: about 187 min, small steps of sell bonus and land
          : 3); // 스마트팜 and on, endless
export let COST_ANCHORS = [
  [1, 18_000], [4, 93_000], [7, 240_000], [10, 480_000], [15, 640_000], [20, 1_100_000],
  [25, 1_200_000], [30, 1_700_000], [35, 2_400_000], [40, 15_000_000], [45, 16_000_000], [50, 26_000_000],
  [55, 460_000_000], [60, 1_200_000_000], [65, 1_300_000_000], [70, 1_600_000_000], [75, 1_700_000_000], [80, 1_900_000_000],
  [85, 2_100_000_000], [90, 2_400_000_000], [95, 2_400_000_000], [100, 2_500_000_000], [105, 2_600_000_000], [110, 3_100_000_000],
  [115, 3_700_000_000], [120, 4_500_000_000], [125, 4_700_000_000], [130, 4_800_000_000], [135, 5_700_000_000], [140, 6_100_000_000],
  [145, 7_500_000_000], [150, 11_000_000_000],
];
export const COST_GROWTH_AFTER = 1.06;
let costOverride = null;
// The balance tool tries cost tables without editing this file.
export function setCostOverride(fn) { costOverride = fn; costCache.clear(); }
const costCache = new Map();
export function levelCost(level) {
  if (costOverride) return nice(costOverride(level));
  let c = costCache.get(level);
  if (c !== undefined) return c;
  const A = COST_ANCHORS;
  if (level >= A[A.length - 1][0]) c = A[A.length - 1][1] * COST_GROWTH_AFTER ** (level - A[A.length - 1][0]);
  else {
    let k = 0;
    while (A[k + 1][0] <= level) k++;
    const [l0, c0] = A[k], [l1, c1] = A[k + 1];
    c = c0 * (c1 / c0) ** ((level - l0) / (l1 - l0));
  }
  c = nice(c);
  costCache.set(level, c);
  return c;
}

// Each level sells everything a little dearer: the reason to keep levelling past 150.
export const SELL_BONUS_PER_LEVEL = 0.04;
export const sellMult = level => 1 + SELL_BONUS_PER_LEVEL * (level - 1);
// `bonus`: extra share on top, e.g. CODEX_SELL_BONUS once the 도감 is complete.
export const sellValue = (step, level, bonus = 0) => nice(CROPS[step].value * (sellMult(level) + bonus));

// ---- 도감 (js/codex.js) ----------------------------------------------------------------------
// A page opens when its crop unlocks. Answering its quiz right the first time pays this share
// of the current level-up cost; reading every page makes everything sell dearer for good.
export const CODEX_REWARD = 0.5;
export const CODEX_SELL_BONUS = 0.1;

// ---- land ---------------------------------------------------------------------------------
// Starts 4x3 and gains a column, then a row, every few levels (slower later); 줌 shows it.
export const LAND_START = { cols: 4, rows: 3 };
export const LAND_MAX = { cols: 40, rows: 40 };
export function landGrowths(level) {
  if (level <= 20) return Math.floor((level - 1) / 2); // every 2 levels
  if (level <= 150) return 9 + Math.floor((level - 20) / 3); // every 3 levels
  return 52 + Math.floor((level - 150) / 6); // then every 6, up to LAND_MAX
}
export function landSize(level) {
  const g = landGrowths(level);
  return {
    cols: Math.min(LAND_MAX.cols, LAND_START.cols + Math.ceil(g / 2)),
    rows: Math.min(LAND_MAX.rows, LAND_START.rows + Math.floor(g / 2)),
  };
}

// ---- workers (일꾼) ------------------------------------------------------------------------
// Later workers are stronger and more convenient (user, 1차). A robot does every job.
export const WORKERS = {
  planter: { name: '심기 일꾼', icon: '🌱', desc: '빈 땅에 씨앗을 심어요', unlock: 5, price: 0.15 },
  waterer: { name: '물주기 일꾼', icon: '💧', desc: '자라는 씨앗에 물을 줘요', unlock: 10, price: 0.2 },
  harvester: { name: '수확 일꾼', icon: '🧺', desc: '더 못 합치는 채소를 수확해요', unlock: 15, price: 0.3 },
  merger: { name: '합치기 일꾼', icon: '🤝', desc: '같은 채소를 찾아 합쳐요', unlock: 20, price: 0.4 },
  robot: { name: '농장 로봇', icon: '🤖', desc: '심기·물주기·합치기·수확을 다 해요', unlock: SMART_LEVEL, price: 1 },
};
export const WORKER_KEYS = Object.keys(WORKERS);
export const WORKER_PRICE_GROWTH = 1.25; // each worker of a type you already have costs more
export const workerPrice = (type, level, owned) =>
  nice(levelCost(level) * WORKERS[type].price * WORKER_PRICE_GROWTH ** owned);
// 일꾼 밥값 (user, 5차): workers eat part of every harvest (a robot runs on electricity),
// so a bigger crew earns a little less per crop. Tuned so the whole game is ~10% slower.
export const UPKEEP_PER_WORKER = 0.009; // share of each harvest one worker eats
export const UPKEEP_MAX = 0.12; // the crew never eats more than this share
export const upkeepShare = workers => Math.min(UPKEEP_MAX, UPKEEP_PER_WORKER * workers);
export const maxWorkers = level => (level < WORKERS.planter.unlock ? 0 : Math.min(40, 1 + Math.floor((level - 5) / 4)));
export const maxWorkerLevel = level => (level < 50 ? 5 : 10);
// New workers from the shop start higher later on, so Lv10 workers are reachable.
export const shopWorkerLevel = level => Math.min(maxWorkerLevel(level) - 1, 1 + Math.floor(level / 30));
export const workerSpeed = lv => 1.3 + 0.25 * (lv - 1); // cells per second
export const workerWorkSec = lv => 1.1 * 0.86 ** (lv - 1); // time spent on one job
export const waterRadius = lv => (lv >= 7 ? 2 : lv >= 3 ? 1 : 0); // waters nearby seeds too
export const ROBOT_BONUS_LV = 2; // a robot works like a worker this many levels higher

// ---- 편의 기능 (one-tap buttons) ------------------------------------------------------------
// Each button needs `cool` seconds to fill up again, so workers stay worth having.
export const FEATURES = {
  plantAll: { name: '모두 심기', icon: '🌱', unlock: 8, cool: 20 },
  waterAll: { name: '모두 물 주기', icon: '💧', unlock: 12, cool: 20 },
  mergeAll: { name: '모두 합치기', icon: '🤝', unlock: 35, cool: 30 },
  harvestAll: { name: '다 큰 것 수확', icon: '🧺', unlock: 50, cool: 30 },
};
export const FEATURE_KEYS = Object.keys(FEATURES);

// ---- 꺼 둔 동안 (offline) ---------------------------------------------------------------------
// The kid plays ~15 minutes a day, so a long absence must not beat playing (user, 2차).
// While playing, the farm keeps an average of money earned per second (EARN_WINDOW_SEC).
// Away time counts up to OFFLINE_MAX_SEC, paid at OFFLINE_RATE of that pace, and only with
// at least one worker. 1h × 6% = about 4 minutes of play, under a third of a 15-minute day.
export const OFFLINE_MAX_SEC = 60 * 60;
export const OFFLINE_RATE = 0.06;
export const OFFLINE_MIN_SEC = 60; // shorter absences are not worth a popup
export const EARN_WINDOW_SEC = 300;

// ---- start --------------------------------------------------------------------------------
export const START_MONEY = 1_500;

// Korean particles after a word: josa('오이', '을', '를') → '오이를', josa('감자', '은', '는') → '감자는'.
export function josa(word, withFinal, without) {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  const hasFinal = code >= 0 && code <= 11171 ? code % 28 !== 0 : false;
  return word + (hasFinal ? withFinal : without);
}

// What a level brings, in words for the level-up popup.
export function unlocksAt(level) {
  const out = [];
  const t = TIERS.find(x => x.from === level);
  if (t && level > 1) out.push(`🏡 ${josa(t.name, '이', '가')} 되었어요!`);
  CROPS.forEach(c => { if (c.unlock === level && level > 1) out.push(`${josa(c.name, '을', '를')} 만들 수 있어요 (📖 도감에 새 글)`); });
  for (const k of WORKER_KEYS) if (WORKERS[k].unlock === level) out.push(`${WORKERS[k].icon} ${josa(WORKERS[k].name, '을', '를')} 살 수 있어요`);
  for (const k of FEATURE_KEYS) if (FEATURES[k].unlock === level) out.push(`${FEATURES[k].icon} '${FEATURES[k].name}' 버튼이 생겼어요`);
  if (level === GREENHOUSE_LEVEL) out.push('채소가 1.5배 빨리 자라요');
  if (level === 50) out.push('일꾼을 레벨 10까지 키울 수 있어요');
  if (level > 1 && maxWorkers(level) > maxWorkers(level - 1) && level !== WORKERS.planter.unlock) out.push(`일꾼을 ${maxWorkers(level)}명까지 둘 수 있어요`);
  const a = landSize(level - 1), b = landSize(level);
  if (level > 1 && (a.cols !== b.cols || a.rows !== b.rows)) out.push(`땅이 넓어졌어요 (${b.cols}×${b.rows})`);
  out.push(`파는 값 +${Math.round(SELL_BONUS_PER_LEVEL * 100 * (level - 1))}%`);
  return out;
}

// Round to 2 significant figures so prices read nicely (12,000 not 12,347).
export function nice(n) {
  if (n < 100) return Math.round(n);
  const p = 10 ** (Math.floor(Math.log10(n)) - 1);
  return Math.round(n / p) * p;
}

// Easy Korean units: 1.2만, 3.5억, 2조. The money gets very large (user, 1차).
const UNITS = [[1e20, '해'], [1e16, '경'], [1e12, '조'], [1e8, '억'], [1e4, '만']];
export function fmt(n) {
  n = Math.floor(n);
  if (n >= 1e24) return n.toExponential(1);
  for (const [v, u] of UNITS) {
    if (n >= v) {
      const x = n / v;
      const s = x >= 100 ? Math.floor(x).toLocaleString('ko-KR') : (Math.floor(x * 10) / 10).toString();
      return s + u;
    }
  }
  return n.toLocaleString('ko-KR');
}
