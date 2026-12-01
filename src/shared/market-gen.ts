import {
  ALL_FORWARD_BOT_ARCHETYPES,
  DEFAULT_FORWARD_BOT_COUNT,
  FORWARD_BOT_META,
  MAX_SUBSTEP,
  STOCKS
} from './constants.js';
import { selectDailyMarketEvent } from './market-events.js';
import type { ForwardBotBriefing, GeneratedDayMarket, GeneratedStockDay, StockSpec } from './types.js';

export function createRng(seed: number): () => number {
  let state = seed >>> 0;
  if (state === 0) {
    state = 0x9e3779b9;
  }
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function round2(n: number): number {
  const r = Math.round((n + Number.EPSILON) * 100) / 100;
  return r === 0 ? 0 : r;
}

type CurvePattern =
  | 'sharp_drop'
  | 'steady_rally'
  | 'v_reversal'
  | 'inverted_v'
  | 'midday_cliff'
  | 'whipsaw';

const PATTERNS: readonly CurvePattern[] = [
  'sharp_drop',
  'steady_rally',
  'v_reversal',
  'inverted_v',
  'midday_cliff',
  'whipsaw'
];

interface PatternTemplate {
  shape: (u: number) => number; // u in [0, 1], returns signed normalized excursion
  headlineZh: (pct: number) => string;
  headlineEn: (pct: number) => string;
}

const PATTERN_TEMPLATES: Record<CurvePattern, PatternTemplate> = {
  sharp_drop: {
    shape: (u) => -1.15 * Math.pow(u, 0.85),
    headlineZh: (pct) => `原始历史：午后抛压连续击穿防线 (${pct.toFixed(1)}%)`,
    headlineEn: (pct) => `Original Timeline: Persistent afternoon selloff (${pct.toFixed(1)}%)`
  },
  steady_rally: {
    shape: (u) => 1.1 * Math.pow(u, 0.9),
    headlineZh: (pct) => `原始历史：买盘全天单边推升至收盘 (${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%)`,
    headlineEn: (pct) => `Original Timeline: Steady trend rally into close (${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%)`
  },
  v_reversal: {
    shape: (u) => (u < 0.55 ? -1.25 * (u / 0.55) : -1.25 + 1.05 * ((u - 0.55) / 0.45)),
    headlineZh: () => '原始历史：早盘深幅下探，午后强力 V 型修复但未收复开盘价',
    headlineEn: () => 'Original Timeline: Morning plunge followed by partial V-shaped rebound'
  },
  inverted_v: {
    shape: (u) => (u < 0.5 ? 1.2 * (u / 0.5) : 1.2 - 1.05 * ((u - 0.5) / 0.5)),
    headlineZh: () => '原始历史：早盘冲高诱多，午后获利回吐大幅回落',
    headlineEn: () => 'Original Timeline: Morning spike faded into afternoon retracement'
  },
  midday_cliff: {
    shape: (u) => (u < 0.48 ? 0.15 * u : -1.2 * ((u - 0.48) / 0.52)),
    headlineZh: () => '原始历史：上午横盘蓄势，13:20 突发闪崩缺口',
    headlineEn: () => 'Original Timeline: Flat morning session before sudden 13:20 cliff drop'
  },
  whipsaw: {
    shape: (u) => 0.85 * Math.sin(u * Math.PI * 2.2) - 0.35 * u,
    headlineZh: () => '原始历史：日内剧烈双向扫盘，多空反复诱陷',
    headlineEn: () => 'Original Timeline: Violent intraday whipsaw across key pivots'
  }
};

function generateStockCurve(
  stock: StockSpec,
  pattern: CurvePattern,
  rng: () => number
): GeneratedStockDay {
  // Subtle opening anchor variation around basePrice
  const anchorFactor = 0.92 + rng() * 0.16;
  const openPrice = round2(Math.max(10, stock.basePrice * anchorFactor));
  const template = PATTERN_TEMPLATES[pattern];
  const amplitude = stock.volatility * (0.85 + rng() * 0.45);

  const substepPrices: number[] = [openPrice];

  let cumulativeNoise = 0;
  for (let s = 1; s <= MAX_SUBSTEP; s++) {
    const u = s / MAX_SUBSTEP;
    const structural = template.shape(u) * amplitude;
    const stepNoise = (rng() - 0.5) * stock.volatility * 0.17;
    cumulativeNoise = cumulativeNoise * 0.72 + stepNoise;
    const raw = openPrice * (1 + structural + cumulativeNoise);
    substepPrices.push(round2(Math.max(10.0, raw)));
  }

  // Extract the 13 reverse-time anchor+trading nodes (even substeps 0, 2, 4, ..., 24)
  const prices: number[] = [];
  for (let s = 0; s <= MAX_SUBSTEP; s += 2) {
    prices.push(substepPrices[s]);
  }

  const closePrice = prices[prices.length - 1];
  const pct = ((closePrice - openPrice) / openPrice) * 100;

  return {
    stockId: stock.id,
    prices,
    substepPrices,
    pattern,
    headlineZh: template.headlineZh(pct),
    headlineEn: template.headlineEn(pct)
  };
}

export function selectDailyForwardBots(
  seed: number,
  dayIndex: number,
  count: number = DEFAULT_FORWARD_BOT_COUNT
): ForwardBotBriefing[] {
  const fwdSeed = (seed ^ Math.imul(dayIndex + 17, 0x7feb352d)) >>> 0;
  const rng = createRng(fwdSeed);

  const pool = [...ALL_FORWARD_BOT_ARCHETYPES];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  const clampedCount = Math.max(0, Math.min(pool.length, Math.trunc(count)));
  const selected = pool.slice(0, clampedCount);

  return selected.map((arch, idx) => {
    const meta = FORWARD_BOT_META[arch];
    let focusStockIds: string[] | undefined;
    if (arch === 'fwd_vwap_whale') {
      const s1 = STOCKS[Math.floor(rng() * STOCKS.length)].id;
      const s2 = STOCKS[(STOCKS.findIndex((s) => s.id === s1) + 1 + Math.floor(rng() * (STOCKS.length - 1))) % STOCKS.length].id;
      focusStockIds = [s1, s2];
    } else if (arch === 'fwd_squeezer') {
      focusStockIds = STOCKS.filter((s) => s.liquidityTier === 'LOW' || s.liquidityTier === 'MEDIUM_LOW').map((s) => s.id);
    }

    return {
      id: `fwd_${dayIndex}_${idx}_${arch}`,
      name: meta.name,
      archetype: arch,
      labelZh: meta.labelZh,
      labelEn: meta.labelEn,
      strategySummary: meta.strategySummary,
      triggerHint: meta.triggerHint,
      focusStockIds,
      leverage: meta.defaultLeverage,
      isPermanent: false
    };
  });
}

export function generateDayMarket(
  seed: number,
  dayIndex: number,
  forwardBotCount: number = DEFAULT_FORWARD_BOT_COUNT
): GeneratedDayMarket {
  const daySeed = (seed ^ Math.imul(dayIndex + 1, 0x9e3779b1)) >>> 0;
  const rng = createRng(daySeed);

  // Shuffle patterns so every day features distinct arbitrage traps & contrarian setups
  const patternPool = [...PATTERNS];
  for (let i = patternPool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [patternPool[i], patternPool[j]] = [patternPool[j], patternPool[i]];
  }

  // Ensure at least one dramatic sharp_drop or midday_cliff and one rally/inverted_v
  if (!patternPool.slice(0, STOCKS.length).includes('sharp_drop')) {
    patternPool[0] = 'sharp_drop';
  }
  if (!patternPool.slice(0, STOCKS.length).includes('steady_rally')) {
    patternPool[1] = 'steady_rally';
  }

  const stocks: Record<string, GeneratedStockDay> = {};
  STOCKS.forEach((stock, idx) => {
    const pattern = patternPool[idx % patternPool.length];
    stocks[stock.id] = generateStockCurve(stock, pattern, rng);
  });

  const forwardBots = selectDailyForwardBots(seed, dayIndex, forwardBotCount);
  const marketEvent = selectDailyMarketEvent(seed, dayIndex);

  return {
    dayIndex,
    stocks,
    forwardBots,
    marketEvent
  };
}
