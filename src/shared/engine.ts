import {
  INITIAL_CASH,
  MAX_DAILY_VOLUME,
  MAX_GROSS_POSITION,
  MAX_TRADING_NODE,
  MIN_PRICE,
  STOCKS,
  STOCKS_BY_ID,
  TIME_NODES
} from './constants.js';
import { createRng } from './market-gen.js';
import type {
  ActivityLevel,
  AnomalyTelemetry,
  CommittedOrder,
  DayAward,
  DayReport,
  DisturbanceLevel,
  EmergentStyleClassification,
  ExecutedOrder,
  LastNodeEcho,
  NetFlowSignal,
  OrderInput,
  PlayerDaySummary,
  PlayerKind,
  StockDayReport,
  StockSpec,
  StockTimelineFrame
} from './types.js';

export function round2(n: number): number {
  const r = Math.round((n + Number.EPSILON) * 100) / 100;
  return r === 0 ? 0 : r;
}

export function normalizeOrderInput(input: OrderInput, _currentPos?: number): number {
  if (!input.action) {
    return input.quantity;
  }
  const absQty = Math.abs(input.quantity);
  if (input.action === 'buy' || input.action === 'cover') {
    return absQty;
  }
  return -absQty;
}

export interface ValidateOrderBatchParams {
  orders: OrderInput[];
  positions: Record<string, number>;
  dailyVolumeUsed: number;
  bankrupt: boolean;
}

export type ValidateOrderBatchResult =
  | { valid: true; normalized: Array<{ stockId: string; quantity: number }> }
  | { valid: false; error: string };

const VALID_ACTIONS = new Set(['buy', 'sell', 'short', 'cover']);

export function validateOrderBatch(params: ValidateOrderBatchParams): ValidateOrderBatchResult {
  const { orders, positions, dailyVolumeUsed, bankrupt } = params;

  if (bankrupt) {
    return { valid: false, error: 'Player is bankrupt and locked out of trading.' };
  }

  if (!Array.isArray(orders)) {
    return { valid: false, error: 'Orders payload must be an array.' };
  }

  const merged = new Map<string, number>();

  for (const item of orders) {
    if (!item || typeof item.stockId !== 'string') {
      return { valid: false, error: 'Each order must specify a valid stockId.' };
    }
    const stockId = item.stockId.toUpperCase();
    const spec = STOCKS_BY_ID[stockId];
    if (!spec) {
      return { valid: false, error: `Unknown stockId: ${item.stockId}` };
    }
    if (typeof item.quantity !== 'number' || !Number.isFinite(item.quantity) || !Number.isInteger(item.quantity)) {
      return { valid: false, error: `Order quantity for ${stockId} must be an integer.` };
    }
    if (item.action !== undefined && !VALID_ACTIONS.has(item.action)) {
      return { valid: false, error: `Invalid order action for ${stockId}: ${String(item.action)}` };
    }

    const q = normalizeOrderInput(item, positions[stockId] ?? 0);
    merged.set(stockId, (merged.get(stockId) ?? 0) + q);
  }

  const normalized: Array<{ stockId: string; quantity: number }> = [];
  const nextPositions: Record<string, number> = { ...positions };
  let batchGrossVolume = 0;

  for (const [stockId, qty] of merged.entries()) {
    if (qty === 0) {
      continue;
    }
    const spec = STOCKS_BY_ID[stockId];
    if (Math.abs(qty) > spec.maxOrderPerNode) {
      return {
        valid: false,
        error: `Order size ${Math.abs(qty)} for ${stockId} exceeds node limit (${spec.maxOrderPerNode}).`
      };
    }
    const nextPos = (nextPositions[stockId] ?? 0) + qty;
    if (Math.abs(nextPos) > spec.maxPosition) {
      return {
        valid: false,
        error: `Resulting position ${nextPos} for ${stockId} exceeds max position (±${spec.maxPosition}).`
      };
    }
    nextPositions[stockId] = nextPos;
    batchGrossVolume += Math.abs(qty);
    normalized.push({ stockId, quantity: qty });
  }

  let nextGrossPosition = 0;
  for (const stock of STOCKS) {
    nextGrossPosition += Math.abs(nextPositions[stock.id] ?? 0);
  }
  if (nextGrossPosition > MAX_GROSS_POSITION) {
    return {
      valid: false,
      error: `Total gross position ${nextGrossPosition} exceeds limit (${MAX_GROSS_POSITION}).`
    };
  }

  if (dailyVolumeUsed + batchGrossVolume > MAX_DAILY_VOLUME) {
    return {
      valid: false,
      error: `Daily volume ${dailyVolumeUsed + batchGrossVolume} exceeds daily quota (${MAX_DAILY_VOLUME}).`
    };
  }

  return { valid: true, normalized };
}

export function reconstructStockTimeline(
  stock: StockSpec,
  originalPrices: number[],
  orders: CommittedOrder[]
): StockDayReport {
  const openPrice = originalPrices[0];
  const frames: StockTimelineFrame[] = [
    {
      node: 0,
      time: TIME_NODES[0].time,
      originalPrice: openPrice,
      rewrittenPrice: openPrice,
      execPrice: openPrice,
      netVolume: 0,
      grossVolume: 0,
      cumulativeNetVolume: 0,
      orders: []
    }
  ];

  const ordersByNode = new Map<number, CommittedOrder[]>();
  for (const order of orders) {
    if (order.stockId !== stock.id) continue;
    const list = ordersByNode.get(order.node) ?? [];
    list.push(order);
    ordersByNode.set(order.node, list);
  }

  let prevCumQ = 0;
  for (let t = 1; t <= MAX_TRADING_NODE; t++) {
    const nodeOrders = ordersByNode.get(t) ?? [];
    const Q_t = nodeOrders.reduce((acc, o) => acc + o.quantity, 0);
    const gross_t = nodeOrders.reduce((acc, o) => acc + Math.abs(o.quantity), 0);

    const originalPrice = originalPrices[t];
    const rawExec = originalPrice + stock.lambda * prevCumQ + (stock.lambda * Q_t) / 2;
    const execPrice = round2(Math.max(MIN_PRICE, rawExec));

    const cumQ = prevCumQ + Q_t;
    const rawRewritten = originalPrice + stock.lambda * cumQ;
    const rewrittenPrice = round2(Math.max(MIN_PRICE, rawRewritten));

    const executedOrders: ExecutedOrder[] = nodeOrders.map((o) => {
      const expectedPnl = round2(o.quantity * (openPrice - originalPrice));
      const actualPnl = round2(o.quantity * (openPrice - execPrice));
      const pnlDelta = round2(actualPnl - expectedPnl);
      return {
        ...o,
        originalPrice,
        execPrice,
        openPrice,
        expectedPnl,
        actualPnl,
        pnlDelta
      };
    });

    frames.push({
      node: t,
      time: TIME_NODES[t].time,
      originalPrice,
      rewrittenPrice,
      execPrice,
      netVolume: Q_t,
      grossVolume: gross_t,
      cumulativeNetVolume: cumQ,
      orders: executedOrders
    });

    prevCumQ = cumQ;
  }

  const lastFrame = frames[frames.length - 1];
  return {
    stockId: stock.id,
    ticker: stock.ticker,
    name: stock.name,
    openPrice,
    originalClose: originalPrices[MAX_TRADING_NODE],
    rewrittenClose: lastFrame.rewrittenPrice,
    frames
  };
}

export interface ReconstructDayPlayerInput {
  id: string;
  name: string;
  kind: PlayerKind;
  cash: number;
  bankrupt: boolean;
}

export function reconstructDay(params: {
  dayIndex: number;
  calendarLabel: string;
  originalPricesByStock: Record<string, number[]>;
  orders: CommittedOrder[];
  players: ReconstructDayPlayerInput[];
}): DayReport {
  const { dayIndex, calendarLabel, originalPricesByStock, orders, players } = params;

  const stockReports: StockDayReport[] = [];
  const allOrders: ExecutedOrder[] = [];

  for (const stock of STOCKS) {
    const prices = originalPricesByStock[stock.id];
    const stockOrders = orders.filter((o) => o.stockId === stock.id);
    const report = reconstructStockTimeline(stock, prices, stockOrders);
    stockReports.push(report);
    for (const frame of report.frames) {
      allOrders.push(...frame.orders);
    }
  }

  allOrders.sort((a, b) => a.node - b.node || a.stockId.localeCompare(b.stockId) || a.id.localeCompare(b.id));

  const playerSummaries: PlayerDaySummary[] = players.map((p) => {
    const pOrders = allOrders.filter((o) => o.playerId === p.id);
    const pnlByStock: Record<string, number> = {};
    for (const stock of STOCKS) {
      pnlByStock[stock.id] = 0;
    }

    let dayPnl = 0;
    let expectedPnl = 0;
    let grossVolume = 0;

    for (const o of pOrders) {
      dayPnl += o.actualPnl;
      expectedPnl += o.expectedPnl;
      grossVolume += Math.abs(o.quantity);
      pnlByStock[o.stockId] = round2((pnlByStock[o.stockId] ?? 0) + o.actualPnl);
    }

    dayPnl = round2(dayPnl);
    expectedPnl = round2(expectedPnl);
    const paradoxDelta = round2(dayPnl - expectedPnl);
    const endCash = p.bankrupt ? round2(p.cash) : round2(p.cash + dayPnl);
    const bankrupt = p.bankrupt || endCash <= 0;

    return {
      playerId: p.id,
      name: p.name,
      kind: p.kind,
      startCash: round2(p.cash),
      dayPnl,
      expectedPnl,
      paradoxDelta,
      endCash,
      bankrupt,
      tradeCount: pOrders.length,
      grossVolume,
      pnlByStock
    };
  });

  const awards: DayAward[] = [];
  const activeSummaries = playerSummaries.filter((s) => s.tradeCount > 0 || !s.bankrupt);

  if (activeSummaries.length > 0) {
    const best = [...activeSummaries].sort((a, b) => b.dayPnl - a.dayPnl)[0];
    awards.push({
      title: '时间线收割者',
      titleEn: 'Timeline Reaper',
      playerId: best.playerId,
      playerName: best.name,
      detail: `单日净收益 ${best.dayPnl >= 0 ? '+' : ''}¥${best.dayPnl.toFixed(0)}`
    });

    const worstParadox = [...activeSummaries].sort((a, b) => a.paradoxDelta - b.paradoxDelta)[0];
    if (worstParadox.paradoxDelta < 0) {
      awards.push({
        title: '因果律受害者',
        titleEn: 'Paradox Casualty',
        playerId: worstParadox.playerId,
        playerName: worstParadox.name,
        detail: `被改写时间线吞噬 ¥${Math.abs(worstParadox.paradoxDelta).toFixed(0)}`
      });
    }

    const bestOracle = [...activeSummaries].sort((a, b) => b.paradoxDelta - a.paradoxDelta)[0];
    if (bestOracle.paradoxDelta > 0) {
      awards.push({
        title: '逆向先知',
        titleEn: 'Contrarian Oracle',
        playerId: bestOracle.playerId,
        playerName: bestOracle.name,
        detail: `从他人扰动中额外获利 +¥${bestOracle.paradoxDelta.toFixed(0)}`
      });
    }
  }

  return {
    dayIndex,
    calendarLabel,
    stocks: stockReports,
    playerSummaries,
    allOrders,
    awards
  };
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function computeAnomalyTelemetry(
  stock: StockSpec,
  openPrice: number,
  orders: CommittedOrder[],
  currentNode: number,
  seed: number,
  dayIndex: number
): AnomalyTelemetry {
  // CRITICAL PRIVACY BOUNDARY:
  // Only include already-locked nodes in reverse time (o.node > currentNode).
  // NEVER include orders from currentNode!
  const lockedOrders = orders.filter((o) => o.stockId === stock.id && o.node > currentNode);

  let grossVol = 0;
  let netVol = 0;
  let lastNodeGross = 0;

  for (const o of lockedOrders) {
    grossVol += Math.abs(o.quantity);
    netVol += o.quantity;
    if (o.node === currentNode + 1) {
      lastNodeGross += Math.abs(o.quantity);
    }
  }

  const telemetrySeed = (seed ^ hashString(`${dayIndex}:${stock.id}:${currentNode}`)) >>> 0;
  const rng = createRng(telemetrySeed);
  const jitter = 0.9 + rng() * 0.2; // ±10% jitter prevents reverse-engineering exact shares

  const impactPct = ((Math.abs(netVol) * stock.lambda) / Math.max(openPrice, 1)) * 100 * jitter;
  const grossRatio = (grossVol / Math.max(stock.maxPosition, 1)) * jitter;
  const lastRatio = (lastNodeGross / Math.max(stock.maxOrderPerNode, 1)) * jitter;

  let disturbance: DisturbanceLevel = 'NONE';
  if (impactPct >= 14 || grossRatio >= 1.6) disturbance = 'CRITICAL';
  else if (impactPct >= 8 || grossRatio >= 1.0) disturbance = 'SEVERE';
  else if (impactPct >= 3.5 || grossRatio >= 0.45) disturbance = 'MODERATE';
  else if (grossVol > 0) disturbance = 'LOW';

  let activity: ActivityLevel = 'QUIET';
  if (grossRatio >= 1.8) activity = 'EXTREME';
  else if (grossRatio >= 1.0) activity = 'HIGH';
  else if (grossRatio >= 0.45) activity = 'MODERATE';
  else if (grossVol > 0) activity = 'LOW';

  const netPctSigned = ((netVol * stock.lambda) / Math.max(openPrice, 1)) * 100 * jitter;
  let netFlow: NetFlowSignal = 'BALANCED';
  if (netVol > 0) {
    if (netPctSigned >= 7 || netVol >= stock.maxOrderPerNode * 1.1) {
      netFlow = 'STRONG_INFLOW';
    } else if (netPctSigned >= 1.5 || netVol >= 15) {
      netFlow = 'SUSPECTED_INFLOW';
    }
  } else if (netVol < 0) {
    if (netPctSigned >= 7 || Math.abs(netVol) >= stock.maxOrderPerNode * 1.1) {
      netFlow = 'STRONG_OUTFLOW';
    } else if (netPctSigned >= 1.5 || Math.abs(netVol) >= 15) {
      netFlow = 'SUSPECTED_OUTFLOW';
    }
  }

  let lastNodeEcho: LastNodeEcho = 'CALM';
  if (lastRatio >= 0.85) lastNodeEcho = 'SURGE';
  else if (lastRatio >= 0.2) lastNodeEcho = 'RIPPLE';

  const disturbanceScore = Math.min(1, round2(Math.max(impactPct / 16, grossRatio / 1.8)));

  return {
    disturbance,
    activity,
    netFlow,
    lastNodeEcho,
    disturbanceScore
  };
}

export function classifyPlayerArchetype(
  playerId: string,
  pastDays: DayReport[]
): EmergentStyleClassification {
  const playerOrders: ExecutedOrder[] = [];
  for (const day of pastDays) {
    for (const o of day.allOrders) {
      if (o.playerId === playerId) {
        playerOrders.push(o);
      }
    }
  }

  if (playerOrders.length === 0) {
    return {
      archetypeZh: '观测者',
      archetypeEn: 'Timeline Observer',
      description: '保持零仓位穿过所有时间节点，未留下任何历史痕迹'
    };
  }

  let avgNode = 0;
  let lowLiqGross = 0;
  let totalGross = 0;
  let contrarianTrades = 0;
  const distinctStocks = new Set<string>();

  for (const o of playerOrders) {
    avgNode += o.node;
    const absQ = Math.abs(o.quantity);
    totalGross += absQ;
    distinctStocks.add(o.stockId);
    const spec = STOCKS_BY_ID[o.stockId];
    if (spec && (spec.liquidityTier === 'LOW' || spec.liquidityTier === 'MEDIUM_LOW')) {
      lowLiqGross += absQ;
    }
    if (o.expectedPnl < 0) {
      contrarianTrades++;
    }
  }

  avgNode /= playerOrders.length;
  const lowLiqRatio = totalGross > 0 ? lowLiqGross / totalGross : 0;
  const contrarianRatio = contrarianTrades / playerOrders.length;

  let totalParadoxDelta = 0;
  for (const day of pastDays) {
    const summary = day.playerSummaries.find((s) => s.playerId === playerId);
    if (summary) totalParadoxDelta += summary.paradoxDelta;
  }

  if (contrarianRatio >= 0.45 || (totalParadoxDelta > 3000 && contrarianRatio >= 0.25)) {
    return {
      archetypeZh: '逆向投机者',
      archetypeEn: 'Contrarian Speculator',
      description: '敢于反向押注明显的历史走势，把其他玩家的贪婪化为自己的收益'
    };
  }
  if (lowLiqRatio >= 0.52) {
    return {
      archetypeZh: '时间线操纵者',
      archetypeEn: 'Timeline Manipulator',
      description: '偏好低流动性高滑点标的，主动改写前序节点的历史成交价'
    };
  }
  if (avgNode <= 5.2) {
    return {
      archetypeZh: '最后行动者',
      archetypeEn: 'Late Mover',
      description: '习惯在交易日后半程按兵不动，收集扰动信号后在开盘前夕收割'
    };
  }
  if (distinctStocks.size >= 4 && totalGross / Math.max(pastDays.length, 1) <= 220) {
    return {
      archetypeZh: '保守对冲者',
      archetypeEn: 'Conservative Hedger',
      description: '多标的分散仓位稳健复利，有效回避单一时间线的剧烈反噬'
    };
  }

  return {
    archetypeZh: '历史套利者',
    archetypeEn: 'Historical Arbitrageur',
    description: '立足原始曲线套利空间，在流动性与扰动风险之间精准权衡'
  };
}

export function getInitialCash(): number {
  return INITIAL_CASH;
}
