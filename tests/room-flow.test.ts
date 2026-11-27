import { describe, expect, it } from 'vitest';
import { RoomManager } from '../src/server/room-manager.js';

async function runFullBotMatch(seed: number) {
  const manager = new RoomManager();
  try {
    const created = manager.createGame({
      name: 'Determinism Arena',
      config: {
        totalDays: 5,
        nodeDurationSec: 0,
        briefingDurationSec: 0,
        infoMode: 'partial',
        seed
      },
      autoBots: ['arbitrageur', 'contrarian', 'manipulator', 'late_mover', 'hedger']
    });

    const gameId = created.gameId;
    manager.startGame(gameId);

    // Because nodeDurationSec=0 and bots run with 5ms setTimeout per node, wait until GAME_OVER
    const deadline = Date.now() + 8000;
    while (Date.now() < deadline) {
      const room = manager.getRoom(gameId);
      if (room.phase === 'GAME_OVER') {
        const rankings = room.finalRankings!;
        const pastDaysCount = room.pastDays.length;
        return { rankings, pastDaysCount };
      }
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error('Bot match did not reach GAME_OVER within 8s');
  } finally {
    manager.shutdown();
  }
}

describe('Room Flow & Deterministic 5-Day Simulation', () => {
  it('completes a full 5-day 5-bot match deterministically with identical results for the same seed', async () => {
    const run1 = await runFullBotMatch(133742);
    const run2 = await runFullBotMatch(133742);

    expect(run1.pastDaysCount).toBe(5);
    expect(run1.rankings.length).toBe(5);
    expect(run1.rankings.every((r) => Number.isFinite(r.finalCash))).toBe(true);
    expect(run1.rankings.some((r) => r.totalTrades > 0)).toBe(true);

    // Exact deterministic equivalence across runs with identical seed
    const stripIds = (list: typeof run1.rankings) =>
      list.map((r) => ({
        rank: r.rank,
        name: r.name,
        botArchetype: r.botArchetype,
        finalCash: r.finalCash,
        totalPnl: r.totalPnl,
        totalTrades: r.totalTrades,
        equityCurve: r.equityCurve
      }));

    expect(stripIds(run1.rankings)).toEqual(stripIds(run2.rankings));
  });
});
