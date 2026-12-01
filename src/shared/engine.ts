import {
  INITIAL_CASH,
  MAX_DAILY_VOLUME,
  MAX_GROSS_POSITION,
  MAX_SUBSTEP,
  MAX_TRADING_NODE,
  MIN_PRICE,
  RETAIL_HERD_META,
  STOCKS,
  STOCKS_BY_ID,
  SUBSTEP_NODES,
  TIME_NODES
} from './constants.js';
import {
  decideForwardBotSubstepOrder,
  decideRetailHerdSubstepOrder,
  isForwardBotArchetype
} from './forward-bots.js';
import { createRng } from './market-gen.js';
import type {
  ActivityLevel,
  AnomalyTelemetry,
  AugmentSpec,
  CommittedOrder,
  DayAward,
  DayReport,
  DisturbanceLevel,
  EmergentStyleClassification,
  ExecutedOrder,
  ForwardActorDaySummary,
  ForwardBotBriefing,
  LastNodeEcho,
  MarketEventSpec,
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

export function getEffectiveStockLimits(
  stock: StockSpec,
  leverage = 1,
  augment?: AugmentSpec | null
): { maxOrderPerNode: number; maxPosition: number } {
  const lev = Math.max(1, Math.trunc(leverage));
  const mods = augment?.modifiers;
  let nodeMult = mods?.allNodeCapMultiplier ?? 1;
  if (
    mods?.lowLiqNodeCapMultiplier &&
    (stock.liquidityTier === 'LOW' || stock.liquidityTier === 'MEDIUM_LOW')
  ) {
    nodeMult *= mods.lowLiqNodeCapMultiplier;
  }
  const posMult = mods?.grossPositionMultiplier ?? 1;
  return {
    maxOrderPerNode: Math.round(stock.maxOrderPerNode * lev * nodeMult),
    maxPosition: Math.round(stock.maxPosition * lev * posMult)
  };
}

export function getEffectivePortfolioLimits(
  leverage = 1,
  augment?: AugmentSpec | null
): { maxGrossPosition: number; maxDailyVolume: number } {
  const lev = Math.max(1, Math.trunc(leverage));
  const mods = augment?.modifiers;
  return {
    maxGrossPosition: Math.round(MAX_GROSS_POSITION * lev * (mods?.grossPositionMultiplier ?? 1)),
    maxDailyVolume: Math.round(MAX_DAILY_VOLUME * lev * (mods?.dailyVolumeMultiplier ?? 1))
  };
}

export interface ValidateOrderBatchParams {
  orders: OrderInput[];
  positions: Record<string, number>;
  dailyVolumeUsed: number;
  bankrupt: boolean;
  leverage?: number;
  augment?: AugmentSpec | null;
}

export type ValidateOrderBatchResult =
  | { valid: true; normalized: Array<{ stockId: string; quantity: number }> }
  | { valid: false; error: string };

const VALID_ACTIONS = new Set(['buy', 'sell', 'short', 'cover']);

export function validateOrderBatch(params: ValidateOrderBatchParams): ValidateOrderBatchResult {
  const { orders, positions, dailyVolumeUsed, bankrupt, leverage = 1, augment = null } = params;
  const portfolioLimits = getEffectivePortfolioLimits(leverage, augment);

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
    const stockLimits = getEffectiveStockLimits(spec, leverage, augment);
    if (Math.abs(qty) > stockLimits.maxOrderPerNode) {
      return {
        valid: false,
        error: `Order size ${Math.abs(qty)} for ${stockId} exceeds node limit (${stockLimits.maxOrderPerNode}).`
      };
    }
    const nextPos = (nextPositions[stockId] ?? 0) + qty;
    if (Math.abs(nextPos) > stockLimits.maxPosition) {
      return {
        valid: false,
        error: `Resulting position ${nextPos} for ${stockId} exceeds max position (±${stockLimits.maxPosition}).`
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
  if (nextGrossPosition > portfolioLimits.maxGrossPosition) {
    return {
      valid: false,
      error: `Total gross position ${nextGrossPosition} exceeds limit (${portfolioLimits.maxGrossPosition}).`
    };
  }

  if (dailyVolumeUsed + batchGrossVolume > portfolioLimits.maxDailyVolume) {
    return {
      valid: false,
      error: `Daily volume ${dailyVolumeUsed + batchGrossVolume} exceeds daily quota (${portfolioLimits.maxDailyVolume}).`
    };
  }

  return { valid: true, normalized };
}

export interface ReconstructStockOptions {
  substepPrices?: number[]; // length 25 (0..24)
  forwardBots?: ForwardBotBriefing[];
  enableRetailHerd?: boolean;
  seed?: number;
  dayIndex?: number;
  herdMultiplier?: number;
  lambdaMultiplier?: number;
  forwardBotScaleMultiplier?: number;
  shortSlippagePenaltyPct?: number;
  playerAugments?: Record<string, AugmentSpec | null | undefined>;
}

function expandToSubstepPrices(originalPrices: number[]): number[] {
  if (originalPrices.length === MAX_SUBSTEP + 1) {
    return originalPrices;
  }
  const expanded: number[] = [];
  for (let i = 0; i < originalPrices.length; i++) {
    expanded.push(originalPrices[i]);
    if (i < originalPrices.length - 1) {
      expanded.push(round2((originalPrices[i] + originalPrices[i + 1]) / 2));
    }
  }
  return expanded;
}

export function reconstructStockTimeline(
  stock: StockSpec,
  originalPrices: number[],
  orders: CommittedOrder[],
  options?: ReconstructStockOptions
): StockDayReport {
  const activeForwardBots = (options?.forwardBots ?? []).filter((b) => isForwardBotArchetype(b.archetype));
  const enableRetailHerd = Boolean(options?.enableRetailHerd);
  const useSubsteps =
    Boolean(options?.substepPrices) || activeForwardBots.length > 0 || enableRetailHerd;

  if (!useSubsteps) {
    // Legacy 13-node pure reverse-time timeline (preserves backward compatibility)
    const openPrice = originalPrices[0];
    const frames: StockTimelineFrame[] = [
      {
        node: 0,
        substep: 0,
        isHalfStep: false,
        time: TIME_NODES[0].time,
        originalPrice: openPrice,
        rewrittenPrice: openPrice,
        execPrice: openPrice,
        netVolume: 0,
        grossVolume: 0,
        reverseNetVolume: 0,
        forwardNetVolume: 0,
        herdNetVolume: 0,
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
          pnlDelta,
          actorKind: 'reverse_player',
          substep: t * 2
        };
      });

      frames.push({
        node: t,
        substep: t * 2,
        isHalfStep: false,
        time: TIME_NODES[t].time,
        originalPrice,
        rewrittenPrice,
        execPrice,
        netVolume: Q_t,
        grossVolume: gross_t,
        reverseNetVolume: Q_t,
        forwardNetVolume: 0,
        herdNetVolume: 0,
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

  // 24-substep Temporal Pincer forward simulation (s = 0..24)
  const substepOrig = options?.substepPrices ?? expandToSubstepPrices(originalPrices);
  const openPrice = substepOrig[0];
  const baseSeed = options?.seed ?? 1337;
  const dayIndex = options?.dayIndex ?? 1;
  const effectiveLambda = stock.lambda * (options?.lambdaMultiplier ?? 1);
  const fwdScale = options?.forwardBotScaleMultiplier ?? 1;
  const shortPenalty = options?.shortSlippagePenaltyPct ?? 0;
  const playerAugments = options?.playerAugments ?? {};

  const frames: StockTimelineFrame[] = [
    {
      node: 0,
      substep: 0,
      isHalfStep: false,
      time: SUBSTEP_NODES[0].time,
      originalPrice: openPrice,
      rewrittenPrice: openPrice,
      execPrice: openPrice,
      netVolume: 0,
      grossVolume: 0,
      reverseNetVolume: 0,
      forwardNetVolume: 0,
      herdNetVolume: 0,
      cumulativeNetVolume: 0,
      orders: []
    }
  ];

  // Index reverse orders by even substep (node * 2)
  const reverseOrdersBySubstep = new Map<number, CommittedOrder[]>();
  for (const order of orders) {
    if (order.stockId !== stock.id) continue;
    const s = order.node * 2;
    const list = reverseOrdersBySubstep.get(s) ?? [];
    list.push(order);
    reverseOrdersBySubstep.set(s, list);
  }

  // Per-forward-bot state & deterministic RNG for this stock
  const forwardPositions = new Map<string, number>();
  const forwardRngs = new Map<string, () => number>();
  for (const fb of activeForwardBots) {
    forwardPositions.set(fb.id, 0);
    const fbSeed = (baseSeed ^ hashString(`fwd:${dayIndex}:${stock.id}:${fb.id}`)) >>> 0;
    forwardRngs.set(fb.id, createRng(fbSeed));
  }

  const rewrittenHistory: number[] = [openPrice];
  let prevCumQ = 0;
  let prevSubstepNet = 0;

  for (let s = 1; s <= MAX_SUBSTEP; s++) {
    const meta = SUBSTEP_NODES[s];
    const originalPrice = substepOrig[s];

    // 1. Causal forward bots decide strictly from rewrittenHistory[0..s-1]
    const forwardCommitted: Array<{ order: CommittedOrder; actorKind: 'forward_bot' | 'retail_herd' }> = [];
    let forwardNet = 0;
    let herdNet = 0;

    for (const fb of activeForwardBots) {
      if (!isForwardBotArchetype(fb.archetype)) continue;
      const curPos = forwardPositions.get(fb.id) ?? 0;
      const qty = decideForwardBotSubstepOrder(fb.archetype, {
        stock,
        substep: s,
        openPrice,
        rewrittenHistory,
        prevSubstepNetVolume: prevSubstepNet,
        currentPosition: curPos,
        leverage: fb.leverage * fwdScale,
        focusStockIds: fb.focusStockIds,
        rng: forwardRngs.get(fb.id)!
      });
      if (qty !== 0) {
        forwardPositions.set(fb.id, curPos + qty);
        forwardNet += qty;
        forwardCommitted.push({
          actorKind: 'forward_bot',
          order: {
            id: `fwd_${dayIndex}_${stock.id}_s${s}_${fb.id}`,
            playerId: fb.id,
            playerName: fb.name,
            stockId: stock.id,
            node: meta.node,
            time: meta.time,
            quantity: qty
          }
        });
      }
    }

    // 2. Permanent Retail Herd (背景股民) reacts with positive feedback to last substep's price move
    if (enableRetailHerd) {
      const herdQty = decideRetailHerdSubstepOrder({
        stock,
        rewrittenHistory,
        herdMultiplier: options?.herdMultiplier ?? 1
      });
      if (herdQty !== 0) {
        herdNet += herdQty;
        forwardCommitted.push({
          actorKind: 'retail_herd',
          order: {
            id: `herd_${dayIndex}_${stock.id}_s${s}`,
            playerId: RETAIL_HERD_META.id,
            playerName: RETAIL_HERD_META.name,
            stockId: stock.id,
            node: meta.node,
            time: meta.time,
            quantity: herdQty
          }
        });
      }
    }

    // 3. Reverse-time players' locked orders (on even substeps only)
    const revOrders = reverseOrdersBySubstep.get(s) ?? [];
    const reverseNet = revOrders.reduce((acc, o) => acc + o.quantity, 0);

    const Q_s = reverseNet + forwardNet + herdNet;
    const gross_s =
      revOrders.reduce((acc, o) => acc + Math.abs(o.quantity), 0) +
      forwardCommitted.reduce((acc, item) => acc + Math.abs(item.order.quantity), 0);

    const rawExec = originalPrice + effectiveLambda * prevCumQ + (effectiveLambda * Q_s) / 2;
    const execPrice = round2(Math.max(MIN_PRICE, rawExec));

    const cumQ = prevCumQ + Q_s;
    const rawRewritten = originalPrice + effectiveLambda * cumQ;
    const rewrittenPrice = round2(Math.max(MIN_PRICE, rawRewritten));

    const executedOrders: ExecutedOrder[] = [
      ...revOrders.map((o) => {
        const expectedPnl = round2(o.quantity * (openPrice - originalPrice));
        const aug = playerAugments[o.playerId];
        const mods = aug?.modifiers;
        let slippageDiscount = mods?.slippageDiscountPct ?? 0;
        if (mods?.earlyNodeSlippageDiscountPct && o.node <= 4) {
          slippageDiscount = Math.max(slippageDiscount, mods.earlyNodeSlippageDiscountPct);
        }
        const selfSlippage = (effectiveLambda * o.quantity) / 2;
        let effectiveExecPrice = execPrice;
        if (slippageDiscount > 0) {
          // Reduce adverse self-impact slippage
          effectiveExecPrice = round2(Math.max(MIN_PRICE, execPrice - selfSlippage * slippageDiscount));
        }
        if (shortPenalty > 0 && o.quantity < 0) {
          // Short borrow squeeze adds extra adverse slippage on short orders
          effectiveExecPrice = round2(Math.max(MIN_PRICE, effectiveExecPrice + selfSlippage * shortPenalty));
        }
        const actualPnl = round2(o.quantity * (openPrice - effectiveExecPrice));
        const pnlDelta = round2(actualPnl - expectedPnl);
        return {
          ...o,
          originalPrice,
          execPrice: effectiveExecPrice,
          openPrice,
          expectedPnl,
          actualPnl,
          pnlDelta,
          actorKind: 'reverse_player' as const,
          substep: s
        };
      }),
      ...forwardCommitted.map(({ order, actorKind }) => ({
        ...order,
        originalPrice,
        execPrice,
        openPrice,
        expectedPnl: 0,
        actualPnl: 0, // Backfilled once final rewrittenClose is known
        pnlDelta: 0,
        actorKind,
        substep: s
      }))
    ];

    frames.push({
      node: meta.node,
      substep: s,
      isHalfStep: meta.isHalfStep,
      time: meta.time,
      originalPrice,
      rewrittenPrice,
      execPrice,
      netVolume: Q_s,
      grossVolume: gross_s,
      reverseNetVolume: reverseNet,
      forwardNetVolume: forwardNet,
      herdNetVolume: herdNet,
      cumulativeNetVolume: cumQ,
      orders: executedOrders
    });

    rewrittenHistory.push(rewrittenPrice);
    prevCumQ = cumQ;
    prevSubstepNet = Q_s;
  }

  // Backfill forward-time actors' PnL relative to rewrittenClose (forward traders mark-to-close)
  const finalClose = frames[frames.length - 1].rewrittenPrice;
  for (const frame of frames) {
    for (const o of frame.orders) {
      if (o.actorKind === 'forward_bot' || o.actorKind === 'retail_herd') {
        o.actualPnl = round2(o.quantity * (finalClose - o.execPrice));
        o.expectedPnl = round2(o.quantity * (substepOrig[MAX_SUBSTEP] - o.originalPrice));
        o.pnlDelta = round2(o.actualPnl - o.expectedPnl);
      }
    }
  }

  return {
    stockId: stock.id,
    ticker: stock.ticker,
    name: stock.name,
    openPrice,
    originalClose: substepOrig[MAX_SUBSTEP],
    rewrittenClose: finalClose,
    frames
  };
}

export interface ReconstructDayPlayerInput {
  id: string;
  name: string;
  kind: PlayerKind;
  cash: number;
  bankrupt: boolean;
  leverage?: number;
  augment?: AugmentSpec | null;
}

export function reconstructDay(params: {
  dayIndex: number;
  calendarLabel: string;
  originalPricesByStock: Record<string, number[]>;
  substepPricesByStock?: Record<string, number[]>;
  orders: CommittedOrder[];
  players: ReconstructDayPlayerInput[];
  forwardBots?: ForwardBotBriefing[];
  enableRetailHerd?: boolean;
  seed?: number;
  herdMultiplier?: number;
  marketEvent?: MarketEventSpec;
}): DayReport {
  const {
    dayIndex,
    calendarLabel,
    originalPricesByStock,
    substepPricesByStock,
    orders,
    players,
    forwardBots = [],
    enableRetailHerd = false,
    seed,
    marketEvent
  } = params;

  // Combine market event effects + any player's herdAmplifier augment
  let effectiveHerdMult = (params.herdMultiplier ?? 1) * (marketEvent?.effects.herdMultiplier ?? 1);
  const playerAugments: Record<string, AugmentSpec | null | undefined> = {};
  for (const p of players) {
    playerAugments[p.id] = p.augment ?? null;
    if (p.augment?.modifiers.herdAmplifier) {
      effectiveHerdMult *= p.augment.modifiers.herdAmplifier;
    }
  }
  const lambdaMultiplier = marketEvent?.effects.lambdaMultiplier ?? 1;
  const forwardBotScaleMultiplier = marketEvent?.effects.forwardBotScaleMultiplier ?? 1;
  const shortSlippagePenaltyPct = marketEvent?.effects.shortSlippagePenaltyPct ?? 0;

  const stockReports: StockDayReport[] = [];
  const allOrders: ExecutedOrder[] = [];

  for (const stock of STOCKS) {
    const prices = originalPricesByStock[stock.id];
    const substepPrices = substepPricesByStock?.[stock.id];
    const stockOrders = orders.filter((o) => o.stockId === stock.id);
    const report = reconstructStockTimeline(stock, prices, stockOrders, {
      substepPrices,
      forwardBots,
      enableRetailHerd,
      seed,
      dayIndex,
      herdMultiplier: effectiveHerdMult,
      lambdaMultiplier,
      forwardBotScaleMultiplier,
      shortSlippagePenaltyPct,
      playerAugments
    });
    stockReports.push(report);
    for (const frame of report.frames) {
      allOrders.push(...frame.orders);
    }
  }

  allOrders.sort(
    (a, b) =>
      (a.substep ?? a.node * 2) - (b.substep ?? b.node * 2) ||
      a.stockId.localeCompare(b.stockId) ||
      a.id.localeCompare(b.id)
  );

  // Compute aggregate forward net flow per stock (for Pincer Rider / Pincer Oracle augments)
  const forwardNetByStock: Record<string, number> = {};
  for (const stock of STOCKS) forwardNetByStock[stock.id] = 0;
  for (const o of allOrders) {
    if (o.actorKind === 'forward_bot' || o.actorKind === 'retail_herd') {
      forwardNetByStock[o.stockId] = (forwardNetByStock[o.stockId] ?? 0) + o.quantity;
    }
  }

  const playerSummaries: PlayerDaySummary[] = players.map((p) => {
    const pOrders = allOrders.filter(
      (o) => o.playerId === p.id && (!o.actorKind || o.actorKind === 'reverse_player')
    );
    const pnlByStock: Record<string, number> = {};
    for (const stock of STOCKS) {
      pnlByStock[stock.id] = 0;
    }

    const aug = p.augment ?? null;
    const mods = aug?.modifiers;

    let baseDayPnl = 0;
    let expectedPnl = 0;
    let grossVolume = 0;
    let augmentBonusPnl = 0;

    for (const o of pOrders) {
      let orderPnl = o.actualPnl;
      let orderBonus = 0;

      if (mods?.profitBoostPct && orderPnl > 0) {
        orderBonus += orderPnl * mods.profitBoostPct;
      }
      if (mods?.lossReductionPct && orderPnl < 0) {
        orderBonus += Math.abs(orderPnl) * mods.lossReductionPct;
      }
      if (mods?.highLiqProfitBonusPct && orderPnl > 0 && STOCKS_BY_ID[o.stockId]?.liquidityTier === 'HIGH') {
        orderBonus += orderPnl * mods.highLiqProfitBonusPct;
      }
      if (mods?.forwardAlignedBonusPct && orderPnl > 0) {
        const fwdNet = forwardNetByStock[o.stockId] ?? 0;
        if (fwdNet !== 0 && Math.sign(o.quantity) === Math.sign(fwdNet)) {
          orderBonus += orderPnl * mods.forwardAlignedBonusPct;
        }
      }
      if (mods?.signFlipBountyPerOrder && o.expectedPnl < 0 && orderPnl > 0) {
        orderBonus += mods.signFlipBountyPerOrder;
      }
      if (mods?.rebatePerShare) {
        orderBonus += Math.abs(o.quantity) * mods.rebatePerShare;
      }

      baseDayPnl += orderPnl;
      augmentBonusPnl += orderBonus;
      expectedPnl += o.expectedPnl;
      grossVolume += Math.abs(o.quantity);
      pnlByStock[o.stockId] = round2((pnlByStock[o.stockId] ?? 0) + orderPnl + orderBonus);
    }

    const rawParadoxDelta = round2(baseDayPnl - expectedPnl);
    if (mods?.positiveParadoxBonusPct && rawParadoxDelta > 0) {
      augmentBonusPnl += rawParadoxDelta * mods.positiveParadoxBonusPct;
    }

    let dayPnl = round2(baseDayPnl + augmentBonusPnl);

    // Circuit Breaker Shield: cap daily loss to maxDailyLossCapPct of start cash
    if (mods?.maxDailyLossCapPct && !p.bankrupt && p.cash > 0) {
      const maxLoss = -round2(p.cash * mods.maxDailyLossCapPct);
      if (dayPnl < maxLoss) {
        augmentBonusPnl += maxLoss - dayPnl;
        dayPnl = maxLoss;
      }
    }

    augmentBonusPnl = round2(augmentBonusPnl);
    expectedPnl = round2(expectedPnl);
    const paradoxDelta = round2(dayPnl - expectedPnl);
    let endCash = p.bankrupt ? round2(p.cash) : round2(p.cash + dayPnl);
    let bankrupt = p.bankrupt || endCash <= 0;

    // Overdrive 4x / bankruptcy floor augment
    if (!p.bankrupt && bankrupt && mods?.preventBankruptcyFloor && mods.preventBankruptcyFloor > 0) {
      const floor = mods.preventBankruptcyFloor;
      augmentBonusPnl = round2(augmentBonusPnl + (floor - endCash));
      endCash = floor;
      dayPnl = round2(endCash - p.cash);
      bankrupt = false;
    }

    return {
      playerId: p.id,
      name: p.name,
      kind: p.kind,
      leverage: p.leverage ?? 1,
      augmentId: aug?.id,
      augmentNameZh: aug?.nameZh,
      augmentBonusPnl,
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

  // Summarize forward bots and permanent retail herd
  const activeForwardBots: ForwardBotBriefing[] = [
    ...forwardBots.filter((b) => isForwardBotArchetype(b.archetype)),
    ...(enableRetailHerd ? [RETAIL_HERD_META] : [])
  ];

  const forwardSummaries: ForwardActorDaySummary[] = activeForwardBots.map((actor) => {
    const aOrders = allOrders.filter((o) => o.playerId === actor.id);
    const pnlByStock: Record<string, number> = {};
    for (const stock of STOCKS) pnlByStock[stock.id] = 0;

    let estimatedPnl = 0;
    let grossVolume = 0;
    let netVolume = 0;
    for (const o of aOrders) {
      estimatedPnl += o.actualPnl;
      grossVolume += Math.abs(o.quantity);
      netVolume += o.quantity;
      pnlByStock[o.stockId] = round2((pnlByStock[o.stockId] ?? 0) + o.actualPnl);
    }

    return {
      actorId: actor.id,
      name: actor.name,
      archetype: actor.archetype,
      actorKind: actor.archetype === 'retail_herd' ? 'retail_herd' : 'forward_bot',
      leverage: actor.leverage,
      tradeCount: aOrders.length,
      grossVolume,
      netVolume,
      estimatedPnl: round2(estimatedPnl),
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
    forwardSummaries,
    activeForwardBots,
    marketEvent,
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
  dayIndex: number,
  options?: {
    stealthPlayerIds?: ReadonlySet<string>;
    zeroJitter?: boolean;
  }
): AnomalyTelemetry {
  // CRITICAL PRIVACY BOUNDARY:
  // Only include already-locked nodes in reverse time (o.node > currentNode).
  // NEVER include orders from currentNode!
  const stealthIds = options?.stealthPlayerIds;
  const lockedOrders = orders.filter(
    (o) =>
      o.stockId === stock.id &&
      o.node > currentNode &&
      !(stealthIds && stealthIds.has(o.playerId))
  );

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
  const jitter = options?.zeroJitter ? 1.0 : 0.9 + rng() * 0.2; // ±10% jitter prevents reverse-engineering exact shares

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
