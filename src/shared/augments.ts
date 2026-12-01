import type { AugmentSpec, AugmentTier } from './types.js';
import { createRng } from './market-gen.js';

export const AUGMENTS: readonly AugmentSpec[] = [
  // ================= SILVER (银级) =================
  {
    id: 'sil_low_slippage',
    tier: 'silver',
    nameZh: '低滑点通道',
    nameEn: 'Low-Slippage Router',
    summary: '当日你所有成交订单的自身价格冲击滑点减免 30%',
    badgeText: '滑点 -30%',
    modifiers: { slippageDiscountPct: 0.3 }
  },
  {
    id: 'sil_volume_boost',
    tier: 'silver',
    nameZh: '扩容日额账户',
    nameEn: 'Expanded Quota',
    summary: '当日最大日交易量上限 +40%，总持仓上限 +25%',
    badgeText: '日额 +40%',
    modifiers: { dailyVolumeMultiplier: 1.4, grossPositionMultiplier: 1.25 }
  },
  {
    id: 'sil_clean_radar',
    tier: 'silver',
    nameZh: '降噪遥测雷达',
    nameEn: 'Denoised Telemetry',
    summary: '异常遥测移除随机抖动，获得最精准的扰动与净流向信号',
    badgeText: '零抖动遥测',
    modifiers: { zeroTelemetryJitter: true }
  },
  {
    id: 'sil_bluechip_edge',
    tier: 'silver',
    nameZh: '大盘蓝筹专精',
    nameEn: 'Blue-Chip Specialist',
    summary: '在 HIGH 流动性标的上的正向日盈利额外获得 +20% 奖金',
    badgeText: '蓝筹盈利 +20%',
    modifiers: { highLiqProfitBonusPct: 0.2 }
  },
  {
    id: 'sil_smallcap_cap',
    tier: 'silver',
    nameZh: '小盘狙击扩容',
    nameEn: 'Small-Cap Capacity',
    summary: '在 LOW / MEDIUM_LOW 流动性标的上的单节点下单上限 +45%',
    badgeText: '小盘单笔 +45%',
    modifiers: { lowLiqNodeCapMultiplier: 1.45 }
  },
  {
    id: 'sil_cash_rebate',
    tier: 'silver',
    nameZh: '做市商返佣',
    nameEn: 'Maker Rebate',
    summary: '当日每成交 1 股（无论盈亏）结算时获得 ¥3.5 手续费返佣',
    badgeText: '每股返佣 ¥3.5',
    modifiers: { rebatePerShare: 3.5 }
  },

  // ================= GOLD (金级) =================
  {
    id: 'gld_dark_pool',
    tier: 'gold',
    nameZh: '暗池隐身协议',
    nameEn: 'Dark Pool Cloak',
    summary: '你的所有订单不会计入对手看到的异常遥测信号中（但仍真实改写价格）',
    badgeText: '遥测隐身',
    modifiers: { darkPoolStealth: true }
  },
  {
    id: 'gld_dawn_ghost',
    tier: 'gold',
    nameZh: '早盘幽灵',
    nameEn: 'Dawn Ghost',
    summary: '在早盘节点（09:50~10:50，Node 1~4）成交的订单滑点减免 55%',
    badgeText: '早盘滑点 -55%',
    modifiers: { earlyNodeSlippageDiscountPct: 0.55 }
  },
  {
    id: 'gld_pincer_rider',
    tier: 'gold',
    nameZh: '正向顺风车',
    nameEn: 'Pincer Rider',
    summary: '每笔与当日正向时间势力最终净流向同向的盈利订单额外 +22% 收益',
    badgeText: '顺势盈利 +22%',
    modifiers: { forwardAlignedBonusPct: 0.22 }
  },
  {
    id: 'gld_leverage_shield',
    tier: 'gold',
    nameZh: '熔断风控护盾',
    nameEn: 'Circuit Breaker Shield',
    summary: '当日结算最大亏损封顶为起始现金的 40%，绝不会因单日重仓穿仓破产',
    badgeText: '单日封顶亏 40%',
    modifiers: { maxDailyLossCapPct: 0.4 }
  },
  {
    id: 'gld_heavy_hammer',
    tier: 'gold',
    nameZh: '重力扭曲重锤',
    nameEn: 'Gravity Hammer',
    summary: '单节点下单上限 +30%，且你的订单可撬动更剧烈的时间线偏离（盈亏滑点减免 15%）',
    badgeText: '单笔 +30% · 滑点 -15%',
    modifiers: { allNodeCapMultiplier: 1.3, slippageDiscountPct: 0.15 }
  },
  {
    id: 'gld_contrarian_bounty',
    tier: 'gold',
    nameZh: '逆行者赏金',
    nameEn: 'Contrarian Bounty',
    summary: '当日每笔“原曲线预期亏损但实际反转盈利”的订单额外获得 +¥1,800 赏金',
    badgeText: '反转赏金 +¥1800/笔',
    modifiers: { signFlipBountyPerOrder: 1800 }
  },

  // ================= PRISMATIC (棱彩级) =================
  {
    id: 'pri_paradox_reaper',
    tier: 'prismatic',
    nameZh: '悖论收割机',
    nameEn: 'Paradox Reaper',
    summary: '当日你赚取的正向因果偏离（paradoxDelta > 0）额外获得 +40% 超级奖金',
    badgeText: '悖论盈利 +40%',
    modifiers: { positiveParadoxBonusPct: 0.4 }
  },
  {
    id: 'pri_all_in_4x',
    tier: 'prismatic',
    nameZh: '破釜沉舟 · 4x',
    nameEn: 'Overdrive 4x',
    summary: '立即解锁 4x 超级杠杆并免除当日破产清算（若穿仓则强制保留 ¥5,000 现金）',
    badgeText: '解锁 4x · 免死一次',
    modifiers: { unlock4xLeverage: true, preventBankruptcyFloor: 5000 }
  },
  {
    id: 'pri_herd_inciter',
    tier: 'prismatic',
    nameZh: '散户煽动大师',
    nameEn: 'Herd Inciter',
    summary: '你在早盘节点下单后，当日背景股民正反馈推力全局放大 ×1.45，且你自身滑点 -25%',
    badgeText: '背景股民 ×1.45',
    modifiers: { herdAmplifier: 1.45, slippageDiscountPct: 0.25 }
  },
  {
    id: 'pri_phantom_banker',
    tier: 'prismatic',
    nameZh: '幽灵庄家',
    nameEn: 'Phantom Banker',
    summary: '暗池隐身 + 全标的仓位上限 +50% + 日交易量上限 +50%',
    badgeText: '隐身 + 仓位/日额 +50%',
    modifiers: {
      darkPoolStealth: true,
      grossPositionMultiplier: 1.5,
      dailyVolumeMultiplier: 1.5,
      allNodeCapMultiplier: 1.5
    }
  },
  {
    id: 'pri_chrono_arbitrage',
    tier: 'prismatic',
    nameZh: '终极时间套利',
    nameEn: 'Chrono Arbitrage',
    summary: '当日你的所有盈利订单额外 +25%，同时所有亏损订单亏损减免 20%',
    badgeText: '盈利 +25% · 亏损 -20%',
    modifiers: { profitBoostPct: 0.25, lossReductionPct: 0.2 }
  },
  {
    id: 'pri_pincer_oracle',
    tier: 'prismatic',
    nameZh: '时间钳形全知',
    nameEn: 'Pincer Oracle',
    summary: '零抖动遥测 + 全时段滑点减免 45% + 正向顺风车盈利 +20%',
    badgeText: '滑点 -45% · 零抖动',
    modifiers: {
      zeroTelemetryJitter: true,
      slippageDiscountPct: 0.45,
      forwardAlignedBonusPct: 0.2
    }
  }
];

export const AUGMENTS_BY_ID: Readonly<Record<string, AugmentSpec>> = Object.fromEntries(
  AUGMENTS.map((a) => [a.id, a])
);

export function pickDayAugmentTier(seed: number, dayIndex: number, totalDays: number): AugmentTier {
  // Progressive excitement with deterministic seed variation
  if (totalDays >= 3 && dayIndex === totalDays) {
    return 'prismatic';
  }
  const rng = createRng((seed ^ Math.imul(dayIndex + 31, 0x27d4eb2d)) >>> 0);
  const r = rng();
  if (dayIndex === 1) {
    return r < 0.65 ? 'silver' : 'gold';
  }
  if (r < 0.3) return 'silver';
  if (r < 0.75) return 'gold';
  return 'prismatic';
}

export function rollAugmentChoicesForPlayer(
  seed: number,
  dayIndex: number,
  playerId: string,
  tier: AugmentTier
): AugmentSpec[] {
  let h = 2166136261;
  const key = `aug:${dayIndex}:${playerId}:${tier}`;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const rng = createRng((seed ^ h) >>> 0);
  const pool = AUGMENTS.filter((a) => a.tier === tier);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, 3);
}
