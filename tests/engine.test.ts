import { describe, expect, it } from 'vitest';
import { AUGMENTS_BY_ID } from '../src/shared/augments.js';
import {
  ALL_REVERSE_BOT_ARCHETYPES,
  FORWARD_BOT_META,
  STOCKS_BY_ID,
  SUBSTEP_NODES,
  TIME_NODES
} from '../src/shared/constants.js';
import {
  computeAnomalyTelemetry,
  reconstructDay,
  reconstructStockTimeline,
  validateOrderBatch
} from '../src/shared/engine.js';
import { decideRetailHerdSubstepOrder } from '../src/shared/forward-bots.js';
import { MARKET_EVENTS } from '../src/shared/market-events.js';
import { selectDailyForwardBots } from '../src/shared/market-gen.js';
import type { CommittedOrder, ForwardBotBriefing, StockSpec } from '../src/shared/types.js';

describe('Shared Market Engine & Causality Math', () => {
  it('matches the exact worked example from design_advise.md Section 2 & 4', () => {
    const customStock: StockSpec = {
      ...STOCKS_BY_ID.TITN,
      id: 'TEST',
      ticker: 'TEST',
      lambda: 1.0
    };

    // Node 0 (09:30): 100, Node 7 (13:20 / mid): 85, Node 12 (15:00 / close): 80
    const originalPrices = [100, 98, 96, 94, 92, 90, 88, 85, 84, 83, 82, 81, 80];

    const orders: CommittedOrder[] = [
      {
        id: 'oA',
        playerId: 'A',
        playerName: 'Player A',
        stockId: 'TEST',
        node: 12,
        time: '15:00',
        quantity: 10
      },
      {
        id: 'oOthers',
        playerId: 'B',
        playerName: 'Others',
        stockId: 'TEST',
        node: 7,
        time: '13:20',
        quantity: 20
      }
    ];

    const report = reconstructStockTimeline(customStock, originalPrices, orders);
    const frameMid = report.frames[7];
    const frameClose = report.frames[12];

    // At close (node 12): Q_prev=20, Q_12=10 => exec = 80 + 20 + 10/2 = 105, rewritten = 80 + 30 = 110
    expect(report.rewrittenClose).toBe(110);
    expect(frameClose.execPrice).toBe(105);
    expect(frameClose.orders[0].expectedPnl).toBe(200); // 10 * (100 - 80)
    expect(frameClose.orders[0].actualPnl).toBe(-50); // 10 * (100 - 105)

    // At mid (node 7): Q_prev=0, Q_7=20 => exec = 85 + 0 + 20/2 = 95, PnL = 20 * (100 - 95) = +100
    expect(frameMid.execPrice).toBe(95);
    expect(frameMid.orders[0].actualPnl).toBe(100);
  });

  it('prevents self-arbitrage round-trips on a flat original price curve', () => {
    const customStock: StockSpec = {
      ...STOCKS_BY_ID.PHNT,
      id: 'FLAT',
      ticker: 'FLAT',
      lambda: 0.25
    };
    const flatPrices = TIME_NODES.map(() => 100);

    // Player pumps at node 4 (+40) and dumps back to flat at node 9 (-40)
    const orders: CommittedOrder[] = [
      { id: '1', playerId: 'P1', playerName: 'P1', stockId: 'FLAT', node: 4, time: '10:50', quantity: 40 },
      { id: '2', playerId: 'P1', playerName: 'P1', stockId: 'FLAT', node: 9, time: '14:00', quantity: -40 }
    ];

    const report = reconstructStockTimeline(customStock, flatPrices, orders);
    const totalPnl = report.frames.flatMap((f) => f.orders).reduce((acc, o) => acc + o.actualPnl, 0);
    expect(totalPnl).toBe(0);
    expect(report.rewrittenClose).toBe(100);
  });

  it('enforces price floor >= 1.00 under extreme shorting', () => {
    const stock = STOCKS_BY_ID.PHNT; // lambda = 0.15
    const prices = TIME_NODES.map(() => 12);
    const orders: CommittedOrder[] = [
      { id: 's1', playerId: 'S', playerName: 'ShortWhale', stockId: 'PHNT', node: 2, time: '10:10', quantity: -500 }
    ];
    const report = reconstructStockTimeline(stock, prices, orders);
    for (const frame of report.frames) {
      expect(frame.execPrice).toBeGreaterThanOrEqual(1);
      expect(frame.rewrittenPrice).toBeGreaterThanOrEqual(1);
    }
  });

  it('enforces order validation limits and bankruptcy lock', () => {
    const basePositions = { TITN: 0, ICAR: 0, PHNT: 0, ATLS: 0, CHRN: 0 };

    // Bankrupt lockout
    const bankruptRes = validateOrderBatch({
      orders: [{ stockId: 'TITN', quantity: 10 }],
      positions: basePositions,
      dailyVolumeUsed: 0,
      bankrupt: true
    });
    expect(bankruptRes.valid).toBe(false);

    // Node limit exceeded (TITN maxOrderPerNode = 100)
    const nodeLimitRes = validateOrderBatch({
      orders: [
        { stockId: 'TITN', quantity: 60 },
        { stockId: 'TITN', quantity: 50 }
      ],
      positions: basePositions,
      dailyVolumeUsed: 0,
      bankrupt: false
    });
    expect(nodeLimitRes.valid).toBe(false);

    // Position limit exceeded (PHNT maxPosition = 120)
    const posLimitRes = validateOrderBatch({
      orders: [{ stockId: 'PHNT', quantity: 30 }],
      positions: { ...basePositions, PHNT: 100 },
      dailyVolumeUsed: 100,
      bankrupt: false
    });
    expect(posLimitRes.valid).toBe(false);

    // Gross exposure limit exceeded (MAX_GROSS_POSITION = 500)
    const grossLimitRes = validateOrderBatch({
      orders: [{ stockId: 'TITN', quantity: 40 }],
      positions: { TITN: 200, ICAR: 150, PHNT: 0, ATLS: 130, CHRN: 0 }, // sum = 480
      dailyVolumeUsed: 480,
      bankrupt: false
    });
    expect(grossLimitRes.valid).toBe(false);

    // Daily volume limit exceeded (MAX_DAILY_VOLUME = 800)
    const dailyVolRes = validateOrderBatch({
      orders: [{ stockId: 'TITN', quantity: 50 }],
      positions: basePositions,
      dailyVolumeUsed: 770,
      bankrupt: false
    });
    expect(dailyVolRes.valid).toBe(false);

    // Valid action normalization
    const validRes = validateOrderBatch({
      orders: [{ stockId: 'TITN', quantity: 25, action: 'short' }],
      positions: basePositions,
      dailyVolumeUsed: 0,
      bankrupt: false
    });
    expect(validRes.valid).toBe(true);
    if (validRes.valid) {
      expect(validRes.normalized).toEqual([{ stockId: 'TITN', quantity: -25 }]);
    }
  });

  it('isolates anomaly telemetry from uncommitted currentNode orders', () => {
    const stock = STOCKS_BY_ID.PHNT;
    const currentNode = 8;
    const onlyCurrentNodeOrders: CommittedOrder[] = [
      { id: 'c1', playerId: 'P1', playerName: 'P1', stockId: 'PHNT', node: 8, time: '13:40', quantity: 60 },
      { id: 'c2', playerId: 'P2', playerName: 'P2', stockId: 'PHNT', node: 7, time: '13:20', quantity: 60 }
    ];

    const telemetry = computeAnomalyTelemetry(stock, 60, onlyCurrentNodeOrders, currentNode, 42, 1);
    expect(telemetry.disturbance).toBe('NONE');
    expect(telemetry.activity).toBe('QUIET');
    expect(telemetry.netFlow).toBe('BALANCED');
    expect(telemetry.lastNodeEcho).toBe('CALM');
  });

  it('marks player bankrupt in reconstructDay if endCash <= 0', () => {
    const prices: Record<string, number[]> = {
      TITN: TIME_NODES.map(() => 100),
      ICAR: TIME_NODES.map(() => 100),
      PHNT: TIME_NODES.map(() => 100),
      ATLS: TIME_NODES.map(() => 100),
      CHRN: TIME_NODES.map(() => 100)
    };
    prices.PHNT[0] = 100;
    prices.PHNT[12] = 200; // Buying at 200 and settling at 100 loses 100 per share

    const report = reconstructDay({
      dayIndex: 1,
      calendarLabel: 'DAY 5',
      originalPricesByStock: prices,
      orders: [
        { id: '1', playerId: 'p1', playerName: 'Risker', stockId: 'PHNT', node: 12, time: '15:00', quantity: 100 }
      ],
      players: [{ id: 'p1', name: 'Risker', kind: 'human', cash: 5000, bankrupt: false }]
    });

    expect(report.playerSummaries[0].endCash).toBeLessThanOrEqual(0);
    expect(report.playerSummaries[0].bankrupt).toBe(true);
  });

  it('triggers Temporal Pincer butterfly cascade via 24-substep forward bots and retail herd', () => {
    const stock = STOCKS_BY_ID.PHNT; // lambda = 0.15
    const flatSubsteps = SUBSTEP_NODES.map(() => 60);
    const panicBot: ForwardBotBriefing = {
      id: 'fwd_test_panic',
      name: FORWARD_BOT_META.fwd_panic_seller.name,
      archetype: 'fwd_panic_seller',
      labelZh: FORWARD_BOT_META.fwd_panic_seller.labelZh,
      labelEn: FORWARD_BOT_META.fwd_panic_seller.labelEn,
      strategySummary: FORWARD_BOT_META.fwd_panic_seller.strategySummary,
      triggerHint: FORWARD_BOT_META.fwd_panic_seller.triggerHint,
      leverage: 2,
      isPermanent: false
    };

    // Baseline: no reverse orders on flat curve -> stays flat
    const baseline = reconstructStockTimeline(stock, TIME_NODES.map(() => 60), [], {
      substepPrices: flatSubsteps,
      forwardBots: [panicBot],
      enableRetailHerd: true,
      seed: 99,
      dayIndex: 1
    });
    expect(baseline.frames).toHaveLength(25);
    expect(baseline.rewrittenClose).toBe(60);

    // Reverse player slams morning node 1 (substep 2) with -60 shares -> triggers panic bot & retail herd
    const slammed = reconstructStockTimeline(
      stock,
      TIME_NODES.map(() => 60),
      [{ id: 'r1', playerId: 'P1', playerName: 'Ambusher', stockId: 'PHNT', node: 1, time: '09:50', quantity: -60 }],
      {
        substepPrices: flatSubsteps,
        forwardBots: [panicBot],
        enableRetailHerd: true,
        seed: 99,
        dayIndex: 1
      }
    );

    const pureLinearDrop = 60 - 60 * stock.lambda; // 51.0 without forward cascade
    expect(slammed.rewrittenClose).toBeLessThan(pureLinearDrop);
    // Half-steps after substep 2 should exhibit forward & herd selling pressure
    expect(slammed.frames[3].herdNetVolume).toBeLessThan(0);
    expect(slammed.frames[3].forwardNetVolume).toBeLessThan(0);
  });

  it('enforces strict causality: forward bots cannot see future original prices', () => {
    const stock = STOCKS_BY_ID.ICAR;
    const baseSubsteps = SUBSTEP_NODES.map((_, i) => 100 + i * 0.5);
    const alteredFuture = baseSubsteps.map((p, i) => (i >= 14 ? p * 1.45 : p));
    const fwdBots = selectDailyForwardBots(777, 1, 3);

    const repA = reconstructStockTimeline(stock, TIME_NODES.map(() => 100), [], {
      substepPrices: baseSubsteps,
      forwardBots: fwdBots,
      enableRetailHerd: true,
      seed: 777,
      dayIndex: 1
    });
    const repB = reconstructStockTimeline(stock, TIME_NODES.map(() => 100), [], {
      substepPrices: alteredFuture,
      forwardBots: fwdBots,
      enableRetailHerd: true,
      seed: 777,
      dayIndex: 1
    });

    // Substeps 0..13 must be bit-for-bit identical despite massive future price change at s >= 14
    for (let s = 0; s <= 13; s++) {
      expect(repA.frames[s].forwardNetVolume).toBe(repB.frames[s].forwardNetVolume);
      expect(repA.frames[s].herdNetVolume).toBe(repB.frames[s].herdNetVolume);
      expect(repA.frames[s].rewrittenPrice).toBe(repB.frames[s].rewrittenPrice);
    }
  });

  it('bounds retail herd positive feedback via tanh saturation on extreme moves', () => {
    const stock = STOCKS_BY_ID.PHNT;
    const extremeUp = decideRetailHerdSubstepOrder({
      stock,
      rewrittenHistory: [60, 120] // +100% single substep
    });
    const extremeDown = decideRetailHerdSubstepOrder({
      stock,
      rewrittenHistory: [60, 10] // -83% single substep
    });
    const maxExpected = Math.round(stock.maxOrderPerNode * 0.36);
    expect(extremeUp).toBeGreaterThan(0);
    expect(extremeUp).toBeLessThanOrEqual(maxExpected);
    expect(extremeDown).toBeLessThan(0);
    expect(Math.abs(extremeDown)).toBeLessThanOrEqual(maxExpected);
    expect(ALL_REVERSE_BOT_ARCHETYPES).toHaveLength(12);
  });

  it('scales order & portfolio caps by leverage and applies augment shields and stealth', () => {
    const basePositions = { TITN: 0, ICAR: 0, PHNT: 0, ATLS: 0, CHRN: 0 };

    // 1x rejects 250 shares on TITN (maxOrderPerNode = 100), 3x accepts it
    const res1x = validateOrderBatch({
      orders: [{ stockId: 'TITN', quantity: 250 }],
      positions: basePositions,
      dailyVolumeUsed: 0,
      bankrupt: false,
      leverage: 1
    });
    expect(res1x.valid).toBe(false);

    const res3x = validateOrderBatch({
      orders: [{ stockId: 'TITN', quantity: 250 }],
      positions: basePositions,
      dailyVolumeUsed: 0,
      bankrupt: false,
      leverage: 3
    });
    expect(res3x.valid).toBe(true);

    // Dark Pool Stealth hides player orders from opponent telemetry
    const stealthOrders: CommittedOrder[] = [
      { id: 's1', playerId: 'STEALTH_P', playerName: 'Ghost', stockId: 'PHNT', node: 10, time: '14:20', quantity: 60 }
    ];
    const telHidden = computeAnomalyTelemetry(
      STOCKS_BY_ID.PHNT,
      60,
      stealthOrders,
      8,
      42,
      1,
      { stealthPlayerIds: new Set(['STEALTH_P']), zeroJitter: true }
    );
    expect(telHidden.disturbance).toBe('NONE');
    expect(telHidden.netFlow).toBe('BALANCED');

    // Circuit Breaker Shield caps loss to 40% of starting cash, and Overdrive 4x prevents bankruptcy
    const prices: Record<string, number[]> = {
      TITN: TIME_NODES.map(() => 100),
      ICAR: TIME_NODES.map(() => 100),
      PHNT: TIME_NODES.map(() => 100),
      ATLS: TIME_NODES.map(() => 100),
      CHRN: TIME_NODES.map(() => 100)
    };
    prices.PHNT[0] = 100;
    prices.PHNT[12] = 220;

    const report = reconstructDay({
      dayIndex: 1,
      calendarLabel: 'DAY 5',
      originalPricesByStock: prices,
      orders: [
        { id: 'o1', playerId: 'p_shield', playerName: 'Shielded', stockId: 'PHNT', node: 12, time: '15:00', quantity: 100 },
        { id: 'o2', playerId: 'p_4x', playerName: 'Overdrive', stockId: 'PHNT', node: 12, time: '15:00', quantity: 100 }
      ],
      players: [
        {
          id: 'p_shield',
          name: 'Shielded',
          kind: 'human',
          cash: 10_000,
          bankrupt: false,
          leverage: 2,
          augment: AUGMENTS_BY_ID.gld_leverage_shield
        },
        {
          id: 'p_4x',
          name: 'Overdrive',
          kind: 'human',
          cash: 10_000,
          bankrupt: false,
          leverage: 4,
          augment: AUGMENTS_BY_ID.pri_all_in_4x
        }
      ],
      marketEvent: MARKET_EVENTS.find((e) => e.id === 'evt_liquidity_crunch')
    });

    const shieldSummary = report.playerSummaries.find((s) => s.playerId === 'p_shield')!;
    expect(shieldSummary.dayPnl).toBe(-4000); // 40% cap of 10,000
    expect(shieldSummary.endCash).toBe(6000);
    expect(shieldSummary.bankrupt).toBe(false);

    const overdriveSummary = report.playerSummaries.find((s) => s.playerId === 'p_4x')!;
    expect(overdriveSummary.endCash).toBe(5000); // Bankruptcy floor saved at ¥5,000
    expect(overdriveSummary.bankrupt).toBe(false);
  });
});
