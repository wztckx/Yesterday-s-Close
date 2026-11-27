import { STOCKS_BY_ID } from '../../shared/constants.js';
import { validateOrderBatch } from '../../shared/engine.js';
import type {
  BotArchetype,
  OrderInput,
  PlayerGameStateView,
  StockStateView
} from '../../shared/types.js';

function clampOrder(
  stock: StockStateView,
  desiredQty: number,
  currentPos: number,
  remainingDailyVol: number,
  remainingGrossCap: number
): number {
  if (desiredQty === 0 || remainingDailyVol <= 0) return 0;

  let q = Math.trunc(desiredQty);
  const maxPerNode = stock.spec.maxOrderPerNode;
  if (q > maxPerNode) q = maxPerNode;
  if (q < -maxPerNode) q = -maxPerNode;

  // Enforce per-stock position cap
  const nextPos = currentPos + q;
  if (nextPos > stock.spec.maxPosition) {
    q = stock.spec.maxPosition - currentPos;
  } else if (nextPos < -stock.spec.maxPosition) {
    q = -stock.spec.maxPosition - currentPos;
  }

  // Enforce daily volume cap
  if (Math.abs(q) > remainingDailyVol) {
    q = Math.sign(q) * remainingDailyVol;
  }

  // Enforce portfolio gross cap
  const currentAbs = Math.abs(currentPos);
  const nextAbs = Math.abs(currentPos + q);
  const grossIncrease = nextAbs - currentAbs;
  if (grossIncrease > remainingGrossCap) {
    // Allow reducing exposure; cap only positive increase
    const maxAllowedAbs = currentAbs + Math.max(0, remainingGrossCap);
    if (q > 0) {
      q = Math.min(q, maxAllowedAbs - currentPos);
    } else if (q < 0) {
      q = Math.max(q, -maxAllowedAbs - currentPos);
    }
  }

  return Math.trunc(q);
}

function getEdgePct(stock: StockStateView): number {
  // Positive edgePct => original price < openPrice => original curve favors buying
  return (stock.openPrice - stock.currentOriginalPrice) / Math.max(stock.openPrice, 1);
}

function isDisturbed(stock: StockStateView): boolean {
  const d = stock.anomaly?.disturbance;
  return d === 'SEVERE' || d === 'CRITICAL';
}

function isModeratelyDisturbed(stock: StockStateView): boolean {
  const d = stock.anomaly?.disturbance;
  return d === 'MODERATE' || d === 'SEVERE' || d === 'CRITICAL';
}

function finalizeBatch(
  state: PlayerGameStateView,
  rawDesired: Array<{ stock: StockStateView; qty: number }>
): OrderInput[] {
  let remainingDaily = state.you.maxDailyVolume - state.you.dailyVolumeUsed;
  let remainingGross = state.you.maxGrossPosition - state.you.grossPosition;
  const result: OrderInput[] = [];

  for (const { stock, qty } of rawDesired) {
    const pos = state.you.positions[stock.spec.id] ?? 0;
    const clamped = clampOrder(stock, qty, pos, remainingDaily, remainingGross);
    if (clamped !== 0) {
      const nextPos = pos + clamped;
      remainingDaily -= Math.abs(clamped);
      remainingGross -= Math.abs(nextPos) - Math.abs(pos);
      result.push({ stockId: stock.spec.id, quantity: clamped });
    }
  }

  const check = validateOrderBatch({
    orders: result,
    positions: state.you.positions,
    dailyVolumeUsed: state.you.dailyVolumeUsed,
    bankrupt: state.you.bankrupt
  });
  return check.valid ? check.normalized : [];
}

function decideArbitrageur(state: PlayerGameStateView, rng: () => number): OrderInput[] {
  const candidates = [...state.stocks]
    .map((stock) => {
      const edge = getEdgePct(stock);
      const liqBonus = stock.spec.liquidityTier === 'HIGH' ? 1.4 : stock.spec.liquidityTier === 'MEDIUM' ? 1.0 : 0.55;
      const distPenalty = isDisturbed(stock) ? 0.15 : isModeratelyDisturbed(stock) ? 0.6 : 1.0;
      return { stock, edge, score: Math.abs(edge) * liqBonus * distPenalty };
    })
    .sort((a, b) => b.score - a.score);

  const picks: Array<{ stock: StockStateView; qty: number }> = [];
  for (const item of candidates.slice(0, 2)) {
    if (Math.abs(item.edge) < 0.025 || item.score < 0.015) continue;
    const pos = state.you.positions[item.stock.spec.id] ?? 0;
    // If disturbance spiked strongly in same direction as our position, trim instead
    if (isDisturbed(item.stock) && pos !== 0) {
      picks.push({ stock: item.stock, qty: -Math.trunc(pos * 0.5) });
      continue;
    }
    const baseSize = Math.round((18 + rng() * 20) * (item.stock.spec.liquidityTier === 'HIGH' ? 1.4 : 0.9));
    const dir = item.edge > 0 ? 1 : -1;
    picks.push({ stock: item.stock, qty: dir * baseSize });
  }
  return finalizeBatch(state, picks);
}

function decideContrarian(state: PlayerGameStateView, rng: () => number): OrderInput[] {
  const picks: Array<{ stock: StockStateView; qty: number }> = [];
  const node = state.currentNode;

  // Contrarian waits 1 step at 15:00 if no telemetry yet, or fades huge >12% traps directly
  for (const stock of state.stocks) {
    const edge = getEdgePct(stock);
    const anomaly = stock.anomaly;
    const flowMatchesEdge =
      anomaly &&
      ((edge > 0 && (anomaly.netFlow === 'SUSPECTED_INFLOW' || anomaly.netFlow === 'STRONG_INFLOW')) ||
        (edge < 0 && (anomaly.netFlow === 'SUSPECTED_OUTFLOW' || anomaly.netFlow === 'STRONG_OUTFLOW')));

    if (flowMatchesEdge && isModeratelyDisturbed(stock) && Math.abs(edge) > 0.04) {
      // Fade the crowded consensus!
      const dir = edge > 0 ? -1 : 1;
      const mult = anomaly.disturbance === 'CRITICAL' ? 1.35 : anomaly.disturbance === 'SEVERE' ? 1.1 : 0.8;
      const qty = Math.round(dir * (28 + rng() * 26) * mult);
      picks.push({ stock, qty });
    } else if (node === 12 && Math.abs(edge) > 0.12 && rng() > 0.35) {
      // Early preemptive fade on obvious trap
      const dir = edge > 0 ? -1 : 1;
      picks.push({ stock, qty: Math.round(dir * (20 + rng() * 20)) });
    }
  }

  return finalizeBatch(state, picks.slice(0, 2));
}

function decideManipulator(state: PlayerGameStateView, rng: () => number): OrderInput[] {
  const node = state.currentNode;
  const targets = state.stocks.filter(
    (s) => s.spec.liquidityTier === 'LOW' || s.spec.liquidityTier === 'MEDIUM_LOW'
  );
  const picks: Array<{ stock: StockStateView; qty: number }> = [];

  for (const stock of targets) {
    const edge = getEdgePct(stock);
    const pos = state.you.positions[stock.spec.id] ?? 0;

    if (node >= 10) {
      // Take initial contrarian or light anchor position on low-liquidity stocks
      if (Math.abs(edge) > 0.06 && Math.abs(pos) < 35) {
        const dir = edge > 0 ? -1 : 1;
        picks.push({ stock, qty: Math.round(dir * (20 + rng() * 15)) });
      }
    } else if (node >= 3 && node <= 8) {
      // Slam timeline to warp earlier traders' execution prices
      const flow = stock.anomaly?.netFlow ?? 'BALANCED';
      if (flow === 'SUSPECTED_INFLOW' || flow === 'STRONG_INFLOW') {
        // Crowd bought in later nodes (node > currentNode). Pushing price UP at earlier node raises their execPrice!
        // Only do this if our own position won't get wrecked, or short at 15:00 + push at mid-day:
        if (pos <= 0 && edge > 0.02) {
          picks.push({ stock, qty: Math.round(35 + rng() * 25) });
        }
      } else if (flow === 'SUSPECTED_OUTFLOW' || flow === 'STRONG_OUTFLOW') {
        if (pos >= 0 && edge < -0.02) {
          picks.push({ stock, qty: -Math.round(35 + rng() * 25) });
        }
      } else if (Math.abs(edge) > 0.08 && rng() > 0.5) {
        const dir = edge > 0 ? 1 : -1;
        picks.push({ stock, qty: Math.round(dir * (30 + rng() * 20)) });
      }
    }
  }

  return finalizeBatch(state, picks.slice(0, 2));
}

function decideLateMover(state: PlayerGameStateView, rng: () => number): OrderInput[] {
  const node = state.currentNode;
  const picks: Array<{ stock: StockStateView; qty: number }> = [];

  if (node > 5) {
    // Only snipe extreme CRITICAL anomalies early
    for (const stock of state.stocks) {
      if (stock.anomaly?.disturbance === 'CRITICAL') {
        const flow = stock.anomaly.netFlow;
        if (flow === 'STRONG_INFLOW') {
          picks.push({ stock, qty: -Math.round(25 + rng() * 15) });
        } else if (flow === 'STRONG_OUTFLOW') {
          picks.push({ stock, qty: Math.round(25 + rng() * 15) });
        }
      }
    }
    return finalizeBatch(state, picks.slice(0, 1));
  }

  // Nodes 5..1: strike with accumulated telemetry!
  for (const stock of state.stocks) {
    const edge = getEdgePct(stock);
    const dist = stock.anomaly?.disturbance ?? 'NONE';
    if ((dist === 'NONE' || dist === 'LOW') && Math.abs(edge) > 0.03) {
      // Clean uncontested edge
      const dir = edge > 0 ? 1 : -1;
      picks.push({ stock, qty: Math.round(dir * (30 + rng() * 35)) });
    } else if ((dist === 'SEVERE' || dist === 'CRITICAL') && stock.anomaly) {
      const flow = stock.anomaly.netFlow;
      if (flow === 'STRONG_INFLOW' || flow === 'SUSPECTED_INFLOW') {
        picks.push({ stock, qty: -Math.round(30 + rng() * 25) });
      } else if (flow === 'STRONG_OUTFLOW' || flow === 'SUSPECTED_OUTFLOW') {
        picks.push({ stock, qty: Math.round(30 + rng() * 25) });
      }
    }
  }

  return finalizeBatch(state, picks.slice(0, 2));
}

function decideHedger(state: PlayerGameStateView, rng: () => number): OrderInput[] {
  const picks: Array<{ stock: StockStateView; qty: number }> = [];
  const ranked = [...state.stocks].sort((a, b) => Math.abs(getEdgePct(b)) - Math.abs(getEdgePct(a)));

  let currentNetShareBias = Object.values(state.you.positions).reduce((acc, p) => acc + p, 0);

  for (const stock of ranked) {
    const pos = state.you.positions[stock.spec.id] ?? 0;
    const edge = getEdgePct(stock);

    if (isDisturbed(stock) && Math.abs(pos) > 20) {
      picks.push({ stock, qty: -Math.trunc(pos * 0.6) });
      continue;
    }
    if (Math.abs(edge) < 0.03 || Math.abs(pos) >= 60) continue;

    let dir = edge > 0 ? 1 : -1;
    // Bias toward balancing portfolio net direction
    if (currentNetShareBias > 50 && dir > 0 && rng() > 0.35) continue;
    if (currentNetShareBias < -50 && dir < 0 && rng() > 0.35) continue;

    const spec = STOCKS_BY_ID[stock.spec.id];
    const size = Math.min(spec.maxOrderPerNode, Math.round(12 + rng() * 14));
    picks.push({ stock, qty: dir * size });
    currentNetShareBias += dir * size;
  }

  return finalizeBatch(state, picks.slice(0, 3));
}

export function decideBotOrders(
  state: PlayerGameStateView,
  archetype: BotArchetype,
  rng: () => number
): OrderInput[] {
  if (state.phase !== 'TRADING' || state.you.bankrupt) {
    return [];
  }

  switch (archetype) {
    case 'arbitrageur':
      return decideArbitrageur(state, rng);
    case 'contrarian':
      return decideContrarian(state, rng);
    case 'manipulator':
      return decideManipulator(state, rng);
    case 'late_mover':
      return decideLateMover(state, rng);
    case 'hedger':
      return decideHedger(state, rng);
    default:
      return [];
  }
}
