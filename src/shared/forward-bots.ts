import { MAX_SUBSTEP } from './constants.js';
import type { ForwardBotArchetype, ForwardBotBriefing, StockSpec } from './types.js';

export interface ForwardDecisionContext {
  stock: StockSpec;
  substep: number; // 1..24
  openPrice: number;
  /** Strictly causal: rewritten prices from substep 0 up to substep - 1 ONLY. */
  rewrittenHistory: readonly number[];
  /** Net volume from the previous substep (s - 1), strictly past. */
  prevSubstepNetVolume: number;
  currentPosition: number;
  leverage: number;
  focusStockIds?: readonly string[];
  rng: () => number;
}

function clampForwardOrder(
  stock: StockSpec,
  desiredQty: number,
  currentPos: number,
  leverage: number
): number {
  if (!Number.isFinite(desiredQty) || desiredQty === 0) return 0;
  const lev = Math.max(1, leverage);
  // Per-substep cap is scaled conservatively since forward bots act 24 times vs 12 for reverse players
  const maxStep = Math.max(4, Math.round(stock.maxOrderPerNode * 0.42 * lev));
  const maxPos = Math.round(stock.maxPosition * 0.9 * lev);

  let q = Math.round(desiredQty);
  if (q > maxStep) q = maxStep;
  if (q < -maxStep) q = -maxStep;

  const nextPos = currentPos + q;
  if (nextPos > maxPos) {
    q = maxPos - currentPos;
  } else if (nextPos < -maxPos) {
    q = -maxPos - currentPos;
  }
  return Math.trunc(q);
}

/**
 * Purely causal forward-time bot decision for a single stock at a given substep (1..24).
 * Forward bots have NO knowledge of reverse-time players, future prices, or original curves.
 */
export function decideForwardBotSubstepOrder(
  archetype: ForwardBotArchetype,
  ctx: ForwardDecisionContext
): number {
  const { stock, substep, openPrice, rewrittenHistory, currentPosition, leverage, focusStockIds, rng } = ctx;
  const len = rewrittenHistory.length;
  if (len === 0) return 0;

  const lastPrice = rewrittenHistory[len - 1];
  const prevPrice = len >= 2 ? rewrittenHistory[len - 2] : openPrice;
  const prev2Price = len >= 3 ? rewrittenHistory[len - 3] : prevPrice;

  const stepRet = (lastPrice - prevPrice) / Math.max(prevPrice, 1);
  const prevStepRet = (prevPrice - prev2Price) / Math.max(prev2Price, 1);
  const fromOpenRet = (lastPrice - openPrice) / Math.max(openPrice, 1);
  const scale = stock.maxOrderPerNode * 0.28 * Math.max(1, leverage);

  let desired = 0;

  switch (archetype) {
    case 'fwd_momentum': {
      // Two consecutive moves in the same direction => chase the trend
      if (len >= 3 && Math.sign(stepRet) === Math.sign(prevStepRet) && Math.abs(stepRet) >= 0.008) {
        const strength = Math.min(1.6, (Math.abs(stepRet) + Math.abs(prevStepRet)) / 0.025);
        desired = Math.sign(stepRet) * scale * (0.65 + 0.45 * strength) * (0.85 + rng() * 0.3);
      } else if (Math.abs(stepRet) >= 0.022) {
        desired = Math.sign(stepRet) * scale * 0.75 * (0.85 + rng() * 0.3);
      }
      break;
    }

    case 'fwd_breakout': {
      // Compare lastPrice against prior intraday high/low (excluding lastPrice)
      if (len >= 3) {
        let priorHigh = openPrice;
        let priorLow = openPrice;
        for (let i = 0; i < len - 1; i++) {
          if (rewrittenHistory[i] > priorHigh) priorHigh = rewrittenHistory[i];
          if (rewrittenHistory[i] < priorLow) priorLow = rewrittenHistory[i];
        }
        if (lastPrice > priorHigh * 1.008 || fromOpenRet >= 0.05) {
          desired = scale * (0.95 + rng() * 0.4);
        } else if (lastPrice < priorLow * 0.992 || fromOpenRet <= -0.05) {
          desired = -scale * (0.95 + rng() * 0.4);
        }
      }
      break;
    }

    case 'fwd_mean_reverter': {
      // Fade deviations from the trailing 4-substep moving average
      const winStart = Math.max(0, len - 4);
      let sum = 0;
      for (let i = winStart; i < len; i++) sum += rewrittenHistory[i];
      const ma = sum / (len - winStart);
      const dev = (lastPrice - ma) / Math.max(ma, 1);
      if (Math.abs(dev) >= 0.032) {
        const strength = Math.min(1.5, Math.abs(dev) / 0.045);
        desired = -Math.sign(dev) * scale * (0.75 + 0.4 * strength) * (0.85 + rng() * 0.3);
      } else if (Math.abs(fromOpenRet) >= 0.08) {
        desired = -Math.sign(fromOpenRet) * scale * 0.6;
      }
      break;
    }

    case 'fwd_panic_seller': {
      // Fragile leveraged long that panic-dumps on sharp drops
      if (stepRet <= -0.022 || fromOpenRet <= -0.06) {
        const panicIntensity = Math.min(2.0, Math.max(Math.abs(stepRet) / 0.02, Math.abs(fromOpenRet) / 0.06));
        desired = -scale * (0.9 + 0.45 * panicIntensity) * (0.9 + rng() * 0.25);
      } else if (substep <= 4 && fromOpenRet >= 0.01 && rng() > 0.45) {
        // Optimistic early buying that sets up panic risk later
        desired = scale * 0.45;
      }
      break;
    }

    case 'fwd_dip_buyer': {
      // Aggressively buys deep drawdowns once selling slows or bounces
      if (fromOpenRet <= -0.06 && stepRet >= -0.018) {
        const depth = Math.min(1.8, Math.abs(fromOpenRet) / 0.07);
        desired = scale * (0.85 + 0.4 * depth) * (0.85 + rng() * 0.3);
      } else if (stepRet <= -0.035) {
        desired = scale * 0.7;
      } else if (fromOpenRet >= 0.06 && currentPosition > 0) {
        // Take profit on strong rebounds
        desired = -Math.min(currentPosition, Math.round(scale * 0.7));
      }
      break;
    }

    case 'fwd_vwap_whale': {
      // Steadily accumulates or distributes 1-2 focus stocks across all 24 substeps
      if (focusStockIds && focusStockIds.includes(stock.id)) {
        const dir = focusStockIds[0] === stock.id ? 1 : -1;
        const pace = substep <= MAX_SUBSTEP - 2 ? 0.52 : 0.25;
        desired = dir * scale * pace * (0.85 + rng() * 0.3);
      }
      break;
    }

    case 'fwd_vol_arb': {
      // Counter-trades violent single-step spikes
      if (Math.abs(stepRet) >= 0.035) {
        const intensity = Math.min(1.6, Math.abs(stepRet) / 0.04);
        desired = -Math.sign(stepRet) * scale * (0.8 + 0.4 * intensity);
      } else if (len >= 4) {
        const p3 = rewrittenHistory[len - 4];
        const swing = (lastPrice - p3) / Math.max(p3, 1);
        if (Math.abs(swing) >= 0.07) {
          desired = -Math.sign(swing) * scale * 0.55;
        }
      }
      break;
    }

    case 'fwd_squeezer': {
      // Hunts low/medium-low liquidity stocks showing upward momentum to trigger short squeezes
      const isTarget =
        (focusStockIds && focusStockIds.includes(stock.id)) ||
        stock.liquidityTier === 'LOW' ||
        stock.liquidityTier === 'MEDIUM_LOW';
      if (isTarget && stepRet >= 0.01 && fromOpenRet >= 0.028) {
        const squeezeBoost = Math.min(1.7, fromOpenRet / 0.04);
        desired = scale * (0.9 + 0.4 * squeezeBoost) * (0.85 + rng() * 0.3);
      } else if (isTarget && stepRet >= 0.025) {
        desired = scale * 0.75;
      }
      break;
    }
  }

  return clampForwardOrder(stock, desired, currentPosition, leverage);
}

/**
 * Permanent "Retail Herd" (背景股民):
 * Pure positive-feedback crowd that always chases the previous substep's rewritten price move.
 * Uses a smooth tanh saturation curve to produce dramatic runs/cascades without numerical explosion.
 */
export function decideRetailHerdSubstepOrder(params: {
  stock: StockSpec;
  rewrittenHistory: readonly number[];
  herdMultiplier?: number;
}): number {
  const { stock, rewrittenHistory, herdMultiplier = 1 } = params;
  const len = rewrittenHistory.length;
  if (len < 2) return 0;

  const lastPrice = rewrittenHistory[len - 1];
  const prevPrice = rewrittenHistory[len - 2];
  const deltaPct = (lastPrice - prevPrice) / Math.max(prevPrice, 1);

  // Deadband for negligible noise (< 0.25%)
  if (Math.abs(deltaPct) < 0.0025) return 0;

  // Sensitivity scales mildly with stock volatility so low-vol blue chips still feel herd flow
  const sensitivity = Math.max(0.018, stock.volatility * 0.18);
  const maxHerdOrder = Math.max(6, Math.round(stock.maxOrderPerNode * 0.36 * herdMultiplier));
  const raw = maxHerdOrder * Math.tanh(deltaPct / sensitivity);

  return Math.trunc(Math.round(raw));
}

export function isForwardBotArchetype(arch: ForwardBotBriefing['archetype']): arch is ForwardBotArchetype {
  return arch !== 'retail_herd';
}
