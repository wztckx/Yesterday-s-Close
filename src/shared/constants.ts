import type { BotArchetype, ForwardBotArchetype, StockSpec } from './types.js';

export const INITIAL_CASH = 100_000;
export const MIN_PRICE = 1.0;
export const MAX_GROSS_POSITION = 500;
export const MAX_DAILY_VOLUME = 800;

export const TIME_NODES: ReadonlyArray<{ node: number; time: string }> = [
  { node: 0, time: '09:30' },
  { node: 1, time: '09:50' },
  { node: 2, time: '10:10' },
  { node: 3, time: '10:30' },
  { node: 4, time: '10:50' },
  { node: 5, time: '11:10' },
  { node: 6, time: '11:30' },
  { node: 7, time: '13:20' },
  { node: 8, time: '13:40' },
  { node: 9, time: '14:00' },
  { node: 10, time: '14:20' },
  { node: 11, time: '14:40' },
  { node: 12, time: '15:00' }
];

export const MAX_TRADING_NODE = 12;
export const MIN_TRADING_NODE = 1;
export const ANCHOR_NODE = 0;

export const SUBSTEP_NODES: ReadonlyArray<{ substep: number; node: number; isHalfStep: boolean; time: string }> = [
  { substep: 0, node: 0, isHalfStep: false, time: '09:30' },
  { substep: 1, node: 0.5, isHalfStep: true, time: '09:40' },
  { substep: 2, node: 1, isHalfStep: false, time: '09:50' },
  { substep: 3, node: 1.5, isHalfStep: true, time: '10:00' },
  { substep: 4, node: 2, isHalfStep: false, time: '10:10' },
  { substep: 5, node: 2.5, isHalfStep: true, time: '10:20' },
  { substep: 6, node: 3, isHalfStep: false, time: '10:30' },
  { substep: 7, node: 3.5, isHalfStep: true, time: '10:40' },
  { substep: 8, node: 4, isHalfStep: false, time: '10:50' },
  { substep: 9, node: 4.5, isHalfStep: true, time: '11:00' },
  { substep: 10, node: 5, isHalfStep: false, time: '11:10' },
  { substep: 11, node: 5.5, isHalfStep: true, time: '11:20' },
  { substep: 12, node: 6, isHalfStep: false, time: '11:30' },
  { substep: 13, node: 6.5, isHalfStep: true, time: '13:10' },
  { substep: 14, node: 7, isHalfStep: false, time: '13:20' },
  { substep: 15, node: 7.5, isHalfStep: true, time: '13:30' },
  { substep: 16, node: 8, isHalfStep: false, time: '13:40' },
  { substep: 17, node: 8.5, isHalfStep: true, time: '13:50' },
  { substep: 18, node: 9, isHalfStep: false, time: '14:00' },
  { substep: 19, node: 9.5, isHalfStep: true, time: '14:10' },
  { substep: 20, node: 10, isHalfStep: false, time: '14:20' },
  { substep: 21, node: 10.5, isHalfStep: true, time: '14:30' },
  { substep: 22, node: 11, isHalfStep: false, time: '14:40' },
  { substep: 23, node: 11.5, isHalfStep: true, time: '14:50' },
  { substep: 24, node: 12, isHalfStep: false, time: '15:00' }
];

export const MAX_SUBSTEP = 24;
export const DEFAULT_FORWARD_BOT_COUNT = 3;

export const DAY_LABELS: readonly string[] = [
  'DAY 5 · FRIDAY',
  'DAY 4 · THURSDAY',
  'DAY 3 · WEDNESDAY',
  'DAY 2 · TUESDAY',
  'DAY 1 · MONDAY'
];

export function getDayLabel(dayIndex: number, totalDays: number): string {
  if (totalDays === 5 && dayIndex >= 1 && dayIndex <= 5) {
    return DAY_LABELS[dayIndex - 1];
  }
  const reverseOffset = totalDays - dayIndex + 1;
  return `DAY -${reverseOffset} · JUMP ${dayIndex}/${totalDays}`;
}

export const STOCKS: readonly StockSpec[] = [
  {
    id: 'TITN',
    ticker: 'TITN',
    name: '泰坦重工',
    nameEn: 'Titan Heavy Industries',
    archetype: '大盘蓝筹 · 高流动性 · 适合稳健套利',
    archetypeEn: 'Blue-Chip · High Liquidity · Steady Arbitrage',
    basePrice: 100,
    volatility: 0.08,
    lambda: 0.04,
    maxPosition: 250,
    maxOrderPerNode: 100,
    liquidityTier: 'HIGH',
    volatilityTier: 'LOW'
  },
  {
    id: 'ICAR',
    ticker: 'ICAR',
    name: '伊卡洛斯科技',
    nameEn: 'Icarus Technologies',
    archetype: '成长科技 · 高波动性 · 适合日内投机',
    archetypeEn: 'Growth Tech · High Volatility · Intraday Speculation',
    basePrice: 140,
    volatility: 0.19,
    lambda: 0.08,
    maxPosition: 180,
    maxOrderPerNode: 80,
    liquidityTier: 'MEDIUM',
    volatilityTier: 'HIGH'
  },
  {
    id: 'PHNT',
    ticker: 'PHNT',
    name: '幻影能源',
    nameEn: 'Phantom Energy',
    archetype: '小盘妖股 · 低流动性 · 极易时间线操纵',
    archetypeEn: 'Small-Cap · Low Liquidity · High Impact Sensitivity',
    basePrice: 60,
    volatility: 0.24,
    lambda: 0.15,
    maxPosition: 120,
    maxOrderPerNode: 60,
    liquidityTier: 'LOW',
    volatilityTier: 'HIGH'
  },
  {
    id: 'ATLS',
    ticker: 'ATLS',
    name: '阿特拉斯工业',
    nameEn: 'Atlas Industrial',
    archetype: '周期重工 · 中等流动性 · 强反转诱因',
    archetypeEn: 'Cyclical · Medium Liquidity · Reversal Bait',
    basePrice: 85,
    volatility: 0.17,
    lambda: 0.09,
    maxPosition: 180,
    maxOrderPerNode: 80,
    liquidityTier: 'MEDIUM',
    volatilityTier: 'HIGH'
  },
  {
    id: 'CHRN',
    ticker: 'CHRN',
    name: '克洛诺斯生物',
    nameEn: 'Chronos BioSystems',
    archetype: '医药研发 · 脉冲冲击 · 中低流动性',
    archetypeEn: 'BioTech · Medium-Low Liquidity · Shock Sensitive',
    basePrice: 120,
    volatility: 0.15,
    lambda: 0.11,
    maxPosition: 150,
    maxOrderPerNode: 70,
    liquidityTier: 'MEDIUM_LOW',
    volatilityTier: 'MEDIUM'
  }
];

export const STOCKS_BY_ID: Readonly<Record<string, StockSpec>> = Object.fromEntries(
  STOCKS.map((s) => [s.id, s])
);

export const BOT_ARCHETYPE_META: Record<
  BotArchetype,
  { name: string; labelZh: string; labelEn: string; summary: string }
> = {
  arbitrageur: {
    name: 'BOT-KRONOS-ARB',
    labelZh: '历史套利者',
    labelEn: 'Historical Arbitrageur',
    summary: '分散低冲击仓位捕捉原始曲线套利，遇到高扰动自动收敛'
  },
  contrarian: {
    name: 'BOT-PARADOX-REV',
    labelZh: '逆向投机者',
    labelEn: 'Contrarian Speculator',
    summary: '专门反向押注极端原始走势与拥挤资金流，狩猎群体贪婪'
  },
  manipulator: {
    name: 'BOT-SHEAR-WHALE',
    labelZh: '时间线操纵者',
    labelEn: 'Timeline Manipulator',
    summary: '重仓冲击低流动性标的，强行扭曲先手玩家的历史成交价'
  },
  late_mover: {
    name: 'BOT-DAWN-SNIPER',
    labelZh: '最后行动者',
    labelEn: 'Late Mover',
    summary: '前期按兵不动收集扰动信号，接近 09:30 开盘锚点精准出手'
  },
  hedger: {
    name: 'BOT-AEGIS-HEDGE',
    labelZh: '保守对冲者',
    labelEn: 'Conservative Hedger',
    summary: '跨标的多空均衡配置，严控时间线撕裂敞口追求复利'
  },
  momentum_chaser: {
    name: 'BOT-VELOX-TREND',
    labelZh: '趋势追随者',
    labelEn: 'Momentum Chaser',
    summary: '在原始曲线单边最陡峭的区间顺势加码，赌市场共识不会彻底反转'
  },
  panic_harvester: {
    name: 'BOT-VULTURE-DIP',
    labelZh: '恐慌收割者',
    labelEn: 'Panic Harvester',
    summary: '专等暴跌闪崩与极端流出信号，在低点大举反手承接筹码'
  },
  volatility_sniper: {
    name: 'BOT-PULSE-SNIPE',
    labelZh: '波动狙击手',
    labelEn: 'Volatility Sniper',
    summary: '只盯高波动成长股与妖股的拐点节点，快进快出精准吃波段'
  },
  shadow_mimic: {
    name: 'BOT-ECHO-MIMIC',
    labelZh: '影舞跟随者',
    labelEn: 'Shadow Mimic',
    summary: '紧盯异常遥测净流向，在低中扰动时搭顺风车、高扰动时果断反水'
  },
  dawn_ambusher: {
    name: 'BOT-SOLAR-AMBUSH',
    labelZh: '早盘伏击者',
    labelEn: 'Dawn Ambusher',
    summary: '专攻 09:50~10:30 早盘节点重仓点火，专门诱发正向 Bot 连锁反应'
  },
  close_scalper: {
    name: 'BOT-DUSK-SCALP',
    labelZh: '尾盘快枪手',
    labelEn: 'Close Scalper',
    summary: '在 14:00~15:00 快速抢占低滑点先机，早盘保持轻仓规避反噬'
  },
  chaos_gambler: {
    name: 'BOT-ENTROPY-DICE',
    labelZh: '混沌骰子',
    labelEn: 'Chaos Gambler',
    summary: '高随机性非线性下注，时不时砸出意外重单打乱所有人的算盘'
  }
};

export const ALL_REVERSE_BOT_ARCHETYPES: readonly BotArchetype[] = Object.keys(
  BOT_ARCHETYPE_META
) as BotArchetype[];

export const FORWARD_BOT_META: Record<
  ForwardBotArchetype,
  {
    name: string;
    labelZh: string;
    labelEn: string;
    strategySummary: string;
    triggerHint: string;
    defaultLeverage: number;
  }
> = {
  fwd_momentum: {
    name: 'FWD-TREND-ALPHA',
    labelZh: '正向动量追击者',
    labelEn: 'Forward Momentum Chaser',
    strategySummary: '实时追踪连续 2 个微步同向涨跌，顺势追涨杀跌放大趋势',
    triggerHint: '连续 2 步同向 > ±0.8% 触发顺势加仓',
    defaultLeverage: 2
  },
  fwd_breakout: {
    name: 'FWD-APEX-BREAK',
    labelZh: '正向突破猎手',
    labelEn: 'Forward Breakout Hunter',
    strategySummary: '紧盯当日开盘价与实时高低点，一旦价格强势突破即重仓追击',
    triggerHint: '价格突破开盘价 ±5% 或创日内新高/新低时重手顺势',
    defaultLeverage: 2
  },
  fwd_mean_reverter: {
    name: 'FWD-EQUIL-MEAN',
    labelZh: '正向均值回归派',
    labelEn: 'Forward Mean Reverter',
    strategySummary: '认为短期急拉急砸终将回归均值，价格偏离近期均线时反向低吸高抛',
    triggerHint: '偏离近 4 微步均价超 ±3.2% 时反向对冲',
    defaultLeverage: 1
  },
  fwd_panic_seller: {
    name: 'FWD-MARGIN-PANIC',
    labelZh: '正向恐慌止损盘',
    labelEn: 'Forward Panic Liquidator',
    strategySummary: '风控极其脆弱的杠杆多头，一旦遭遇急跌立即恐慌踩踏式抛售',
    triggerHint: '单微步下跌超 -2.2% 或累计回撤超 -6% 触发猛烈砸盘',
    defaultLeverage: 3
  },
  fwd_dip_buyer: {
    name: 'FWD-VALUE-DIP',
    labelZh: '正向抄底敢死队',
    labelEn: 'Forward Dip Buyer',
    strategySummary: '酷爱在深幅下探后逆势抄底，专门承接恐慌抛盘并推升反弹',
    triggerHint: '较开盘跌幅超 -6% 且跌势趋缓时大举抄底',
    defaultLeverage: 2
  },
  fwd_vwap_whale: {
    name: 'FWD-VWAP-WHALE',
    labelZh: '正向机构均价鲸',
    labelEn: 'Forward VWAP Whale',
    strategySummary: '每日锁定 1~2 只目标股，无视短期噪音按 24 步均匀执行巨额单边建仓',
    triggerHint: '全天持续对目标标的施加稳定单向资金流',
    defaultLeverage: 2
  },
  fwd_vol_arb: {
    name: 'FWD-GAMMA-DAMP',
    labelZh: '正向振幅压制者',
    labelEn: 'Forward Volatility Arb',
    strategySummary: '高频捕捉最近 3 微步的剧烈单步反转与宽幅震荡，反向吃掉过度波动',
    triggerHint: '单微步振幅 > 3.5% 时立刻反向狙击',
    defaultLeverage: 1
  },
  fwd_squeezer: {
    name: 'FWD-SQUEEZE-BULL',
    labelZh: '正向逼空推土机',
    labelEn: 'Forward Short Squeezer',
    strategySummary: '嗅到连续上涨与低流动性放量时凶猛加码扫货，强行制造逼空行情',
    triggerHint: '连续上涨且涨幅突破 +3% 时在中小盘重手逼空',
    defaultLeverage: 3
  }
};

export const ALL_FORWARD_BOT_ARCHETYPES: readonly ForwardBotArchetype[] = Object.keys(
  FORWARD_BOT_META
) as ForwardBotArchetype[];

export const RETAIL_HERD_META = {
  id: 'fwd_retail_herd',
  name: 'RETAIL-HERD-SWARM',
  archetype: 'retail_herd' as const,
  labelZh: '常驻背景股民',
  labelEn: 'Retail Herd Swarm',
  strategySummary: '代表市场海量散户：永远追涨杀跌，上一微步涨就跟风拉高、跌就跟风砸盘',
  triggerHint: '24 微步全程常驻 · 正反馈 tanh 饱和推力',
  leverage: 1,
  isPermanent: true
};
