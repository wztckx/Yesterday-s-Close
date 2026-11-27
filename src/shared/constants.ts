import type { BotArchetype, StockSpec } from './types.js';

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
  }
};
