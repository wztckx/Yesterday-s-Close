import { createRng } from './market-gen.js';
import type { MarketEventSpec } from './types.js';

export const MARKET_EVENTS: readonly MarketEventSpec[] = [
  {
    id: 'evt_retail_frenzy',
    nameZh: '散户狂热日',
    nameEn: 'Retail Frenzy',
    description: '市场情绪沸腾，常驻背景股民正反馈推力翻倍（×1.8），极易引发雪崩或逼空！',
    badgeText: '背景股民 ×1.8',
    severity: 'HIGH',
    effects: { herdMultiplier: 1.8 }
  },
  {
    id: 'evt_liquidity_crunch',
    nameZh: '流动性枯竭',
    nameEn: 'Liquidity Crunch',
    description: '做市商撤单观望，全市场冲击系数 λ 放大至 1.45 倍，每一笔大单都足以掀翻时间线。',
    badgeText: '全市场 λ ×1.45',
    severity: 'HIGH',
    effects: { lambdaMultiplier: 1.45 }
  },
  {
    id: 'evt_deep_book',
    nameZh: '央妈注水日',
    nameEn: 'Deep Liquidity Injection',
    description: '盘口深度异常充裕，全市场冲击系数 λ 降至 0.72 倍，适合重仓套利与高杠杆对决。',
    badgeText: '全市场 λ ×0.72',
    severity: 'MODERATE',
    effects: { lambdaMultiplier: 0.72 }
  },
  {
    id: 'evt_whale_invasion',
    nameZh: '机构扫货狂潮',
    nameEn: 'Institutional Swarm',
    description: '本日上场的正向时间 Bot 集体火力全开，单步下单体量放大 ×1.45！',
    badgeText: '正向BOT ×1.45',
    severity: 'HIGH',
    effects: { forwardBotScaleMultiplier: 1.45 }
  },
  {
    id: 'evt_short_squeeze_tax',
    nameZh: '融券紧张',
    nameEn: 'Short Borrow Squeeze',
    description: '空头融券稀缺，所有逆向卖出/做空订单的冲击滑点额外增加 20%。',
    badgeText: '做空滑点 +20%',
    severity: 'MODERATE',
    effects: { shortSlippagePenaltyPct: 0.2 }
  },
  {
    id: 'evt_calm_herd',
    nameZh: '散户观望日',
    nameEn: 'Cautious Retail',
    description: '散户被前一日震荡吓破胆，背景股民推力减半（×0.5），正向 Bot 成为绝对主导。',
    badgeText: '背景股民 ×0.5',
    severity: 'LOW',
    effects: { herdMultiplier: 0.5 }
  },
  {
    id: 'evt_temporal_resonance',
    nameZh: '时间线共振',
    nameEn: 'Temporal Resonance',
    description: '时空撕裂加剧：全市场 λ ×1.25 且背景股民推力 ×1.35，因果反噬极为剧烈！',
    badgeText: 'λ ×1.25 · 散户 ×1.35',
    severity: 'HIGH',
    effects: { lambdaMultiplier: 1.25, herdMultiplier: 1.35 }
  },
  {
    id: 'evt_normal_session',
    nameZh: '标准因果交易日',
    nameEn: 'Standard Causal Session',
    description: '无特殊宏观异常，所有参数按基准模型运行，纯粹拼策略与心理博弈。',
    badgeText: '标准基准日',
    severity: 'LOW',
    effects: {}
  }
];

export function selectDailyMarketEvent(seed: number, dayIndex: number): MarketEventSpec {
  const rng = createRng((seed ^ Math.imul(dayIndex + 53, 0x85ebca6b)) >>> 0);
  const idx = Math.floor(rng() * MARKET_EVENTS.length);
  return MARKET_EVENTS[idx];
}
