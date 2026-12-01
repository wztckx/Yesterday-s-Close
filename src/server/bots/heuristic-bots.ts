import { STOCKS_BY_ID } from '../../shared/constants.js';
import { getEffectiveStockLimits, validateOrderBatch } from '../../shared/engine.js';
import type {
  AugmentSpec,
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
  remainingGrossCap: number,
  leverage = 1,
  augment?: AugmentSpec | null
): number {
  if (desiredQty === 0 || remainingDailyVol <= 0) return 0;

  const limits = getEffectiveStockLimits(stock.spec, leverage, augment);
  let q = Math.trunc(desiredQty * Math.max(1, leverage));
  const maxPerNode = limits.maxOrderPerNode;
  if (q > maxPerNode) q = maxPerNode;
  if (q < -maxPerNode) q = -maxPerNode;

  // Enforce per-stock position cap
  const nextPos = currentPos + q;
  if (nextPos > limits.maxPosition) {
    q = limits.maxPosition - currentPos;
  } else if (nextPos < -limits.maxPosition) {
    q = -limits.maxPosition - currentPos;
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
    const clamped = clampOrder(
      stock,
      qty,
      pos,
      remainingDaily,
      remainingGross,
      state.you.leverage,
      state.you.selectedAugment
    );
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
    bankrupt: state.you.bankrupt,
    leverage: state.you.leverage,
    augment: state.you.selectedAugment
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

function decideMomentumChaser(state: PlayerGameStateView, rng: () => number): OrderInput[] {
  // Chases the steepest directional moves on the original curve, betting consensus holds
  const picks: Array<{ stock: StockStateView; qty: number }> = [];
  const ranked = [...state.stocks]
    .map((stock) => {
      const edge = getEdgePct(stock);
      const slope = Math.abs(stock.originalIntradayChangePct) / 100;
      return { stock, edge, score: Math.abs(edge) * (1 + slope * 2) };
    })
    .sort((a, b) => b.score - a.score);

  for (const item of ranked.slice(0, 2)) {
    if (Math.abs(item.edge) < 0.03) continue;
    const dir = item.edge > 0 ? 1 : -1;
    const size = Math.round((24 + rng() * 24) * (1 + Math.min(0.6, Math.abs(item.edge) * 3)));
    picks.push({ stock: item.stock, qty: dir * size });
  }
  return finalizeBatch(state, picks);
}

function decidePanicHarvester(state: PlayerGameStateView, rng: () => number): OrderInput[] {
  // Hunts steep drops and strong outflow signals to scoop cheap shares
  const picks: Array<{ stock: StockStateView; qty: number }> = [];
  const hasPanicForwardBot = state.activeForwardBots.some((b) => b.archetype === 'fwd_panic_seller');

  for (const stock of state.stocks) {
    const edge = getEdgePct(stock);
    const flow = stock.anomaly?.netFlow ?? 'BALANCED';
    // Deep drop on original curve (edge > 0.06 means originalPrice << openPrice) or strong selling panic
    if (edge > 0.06 || flow === 'STRONG_OUTFLOW' || (hasPanicForwardBot && edge > 0.04)) {
      const boost = flow === 'STRONG_OUTFLOW' ? 1.35 : 1.0;
      const qty = Math.round((28 + rng() * 24) * boost);
      picks.push({ stock, qty });
    } else if (edge < -0.09 && flow === 'STRONG_INFLOW') {
      // Also harvest euphoric blow-off tops
      picks.push({ stock, qty: -Math.round(24 + rng() * 20) });
    }
  }
  return finalizeBatch(state, picks.slice(0, 2));
}

function decideVolatilitySniper(state: PlayerGameStateView, rng: () => number): OrderInput[] {
  // Targets HIGH volatility stocks at local inflection points
  const picks: Array<{ stock: StockStateView; qty: number }> = [];
  const node = state.currentNode;
  const highVol = state.stocks.filter((s) => s.spec.volatilityTier === 'HIGH');

  for (const stock of highVol) {
    const curve = stock.originalCurve;
    const cur = curve[node]?.price ?? stock.currentOriginalPrice;
    const prev = curve[Math.max(0, node - 1)]?.price ?? cur;
    const next = curve[Math.min(curve.length - 1, node + 1)]?.price ?? cur;
    const isPivot = (cur > prev && cur > next) || (cur < prev && cur < next);
    const edge = getEdgePct(stock);

    if ((isPivot && Math.abs(edge) > 0.025) || Math.abs(edge) > 0.075) {
      const dir = edge > 0 ? 1 : -1;
      const mult = isPivot ? 1.3 : 0.9;
      picks.push({ stock, qty: Math.round(dir * (22 + rng() * 24) * mult) });
    }
  }
  return finalizeBatch(state, picks.slice(0, 2));
}

function decideShadowMimic(state: PlayerGameStateView, rng: () => number): OrderInput[] {
  // Rides telemetry net flow when disturbance is low/moderate, flips contrarian when critical
  const picks: Array<{ stock: StockStateView; qty: number }> = [];

  for (const stock of state.stocks) {
    const anomaly = stock.anomaly;
    if (!anomaly || anomaly.netFlow === 'BALANCED') continue;
    const isInflow = anomaly.netFlow === 'SUSPECTED_INFLOW' || anomaly.netFlow === 'STRONG_INFLOW';
    const flowDir = isInflow ? 1 : -1;

    if (anomaly.disturbance === 'LOW' || anomaly.disturbance === 'MODERATE') {
      // Ride the wave
      picks.push({ stock, qty: Math.round(flowDir * (18 + rng() * 20)) });
    } else if (anomaly.disturbance === 'CRITICAL') {
      // Betray the overcrowded wave
      picks.push({ stock, qty: Math.round(-flowDir * (28 + rng() * 22)) });
    }
  }

  if (picks.length === 0 && state.currentNode === 12) {
    const best = [...state.stocks].sort((a, b) => Math.abs(getEdgePct(b)) - Math.abs(getEdgePct(a)))[0];
    if (best && Math.abs(getEdgePct(best)) > 0.04) {
      picks.push({ stock: best, qty: Math.sign(getEdgePct(best)) * Math.round(16 + rng() * 14) });
    }
  }
  return finalizeBatch(state, picks.slice(0, 2));
}

function decideDawnAmbusher(state: PlayerGameStateView, rng: () => number): OrderInput[] {
  // Focuses on early morning nodes (1..4) to ignite forward-bot / retail-herd butterfly chains
  const node = state.currentNode;
  const picks: Array<{ stock: StockStateView; qty: number }> = [];
  const hasPanicBot = state.activeForwardBots.some((b) => b.archetype === 'fwd_panic_seller');
  const hasSqueezer = state.activeForwardBots.some((b) => b.archetype === 'fwd_squeezer');

  if (node >= 9) {
    // Plant light afternoon trap positions first
    const target = state.stocks.find(
      (s) => s.spec.liquidityTier === 'LOW' || s.spec.liquidityTier === 'MEDIUM_LOW'
    );
    if (target) {
      const dir = hasPanicBot ? 1 : hasSqueezer ? -1 : getEdgePct(target) >= 0 ? 1 : -1;
      picks.push({ stock: target, qty: Math.round(dir * (18 + rng() * 14)) });
    }
    return finalizeBatch(state, picks);
  }

  if (node <= 4) {
    // Dawn ignition! Heavy impact orders at 09:50..10:50 to trigger forward bots & retail herd
    const ranked = [...state.stocks].sort((a, b) => b.spec.lambda - a.spec.lambda);
    for (const stock of ranked.slice(0, 2)) {
      const pos = state.you.positions[stock.spec.id] ?? 0;
      let dir = getEdgePct(stock) >= 0 ? 1 : -1;
      if (hasPanicBot && pos > 0) {
        // Already long in afternoon -> slam morning down to trigger panic cascade? No, if long in afternoon, want lower execPrice in afternoon => slam morning DOWN!
        dir = -1;
      } else if (hasSqueezer && pos < 0) {
        // Short in afternoon -> want higher execPrice in afternoon => pump morning UP!
        dir = 1;
      }
      picks.push({ stock, qty: Math.round(dir * (35 + rng() * 25)) });
    }
  }
  return finalizeBatch(state, picks);
}

function decideCloseScalper(state: PlayerGameStateView, rng: () => number): OrderInput[] {
  // Strikes hard in afternoon close nodes (9..12), stays light and defensive in the morning
  const node = state.currentNode;
  const picks: Array<{ stock: StockStateView; qty: number }> = [];

  if (node >= 9) {
    const ranked = [...state.stocks].sort((a, b) => Math.abs(getEdgePct(b)) - Math.abs(getEdgePct(a)));
    for (const stock of ranked.slice(0, 2)) {
      const edge = getEdgePct(stock);
      if (Math.abs(edge) < 0.025) continue;
      const dir = edge > 0 ? 1 : -1;
      picks.push({ stock, qty: Math.round(dir * (30 + rng() * 26)) });
    }
  } else if (node <= 3) {
    // Lightly trim if disturbance went extreme
    for (const stock of state.stocks) {
      const pos = state.you.positions[stock.spec.id] ?? 0;
      if (pos !== 0 && isDisturbed(stock)) {
        picks.push({ stock, qty: -Math.trunc(pos * 0.35) });
      }
    }
  }
  return finalizeBatch(state, picks.slice(0, 2));
}

function decideChaosGambler(state: PlayerGameStateView, rng: () => number): OrderInput[] {
  // High-entropy unpredictable sizing and occasional shock orders
  if (rng() < 0.25) return [];
  const picks: Array<{ stock: StockStateView; qty: number }> = [];
  const count = rng() > 0.55 ? 2 : 1;

  for (let i = 0; i < count; i++) {
    const stock = state.stocks[Math.floor(rng() * state.stocks.length)];
    if (!stock) continue;
    const edge = getEdgePct(stock);
    // 65% follow edge, 35% pure chaos contrarian
    const dir = rng() < 0.65 ? (edge >= 0 ? 1 : -1) : rng() < 0.5 ? 1 : -1;
    const isWhaleRoll = rng() > 0.8;
    const size = isWhaleRoll
      ? Math.round(stock.spec.maxOrderPerNode * (0.7 + rng() * 0.3))
      : Math.round(15 + rng() * 35);
    picks.push({ stock, qty: dir * size });
  }
  return finalizeBatch(state, picks);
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
    case 'momentum_chaser':
      return decideMomentumChaser(state, rng);
    case 'panic_harvester':
      return decidePanicHarvester(state, rng);
    case 'volatility_sniper':
      return decideVolatilitySniper(state, rng);
    case 'shadow_mimic':
      return decideShadowMimic(state, rng);
    case 'dawn_ambusher':
      return decideDawnAmbusher(state, rng);
    case 'close_scalper':
      return decideCloseScalper(state, rng);
    case 'chaos_gambler':
      return decideChaosGambler(state, rng);
    default:
      return [];
  }
}
