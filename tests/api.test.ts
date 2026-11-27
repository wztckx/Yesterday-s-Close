import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { createAppServer, type AppServerHandle } from '../src/server/index.js';
import type { PlayerGameStateView } from '../src/shared/types.js';

let activeServer: AppServerHandle | null = null;

afterEach(async () => {
  if (activeServer) {
    await activeServer.close();
    activeServer = null;
  }
});

describe('REST API, Long-Poll & WebSocket Integration', () => {
  it('runs a multi-agent match over REST + /wait + WebSocket without leaking hidden orders', async () => {
    activeServer = await createAppServer({ port: 0 });
    const base = activeServer.baseUrl;

    // 1. OpenAPI & Agent Guide checks
    const openapiRes = await fetch(`${base}/api/openapi.json`);
    expect(openapiRes.status).toBe(200);
    const openapiJson = (await openapiRes.json()) as { openapi: string; paths: Record<string, unknown> };
    expect(openapiJson.openapi).toBe('3.1.0');
    expect(openapiJson.paths['/api/games/{gameId}/orders']).toBeDefined();

    const guideRes = await fetch(`${base}/api/agent-guide`);
    expect(guideRes.status).toBe(200);
    const guideText = await guideRes.text();
    expect(guideText).toContain('Yesterday');

    // 2. Create room with host AgentA + 1 heuristic bot, nodeDurationSec: 0
    const createRes = await fetch(`${base}/api/games`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'API Integration Test',
        hostName: 'AgentA',
        hostKind: 'ai_agent',
        autoBots: ['contrarian'],
        config: {
          totalDays: 1,
          nodeDurationSec: 0,
          briefingDurationSec: 0,
          infoMode: 'partial',
          seed: 999
        }
      })
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      gameId: string;
      hostPlayerId: string;
      hostToken: string;
    };

    // 3. Join second agent AgentB via /join
    const joinRes = await fetch(`${base}/api/games/${created.gameId}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'AgentB', kind: 'ai_agent' })
    });
    expect(joinRes.status).toBe(200);
    const joinedB = (await joinRes.json()) as {
      playerId: string;
      token: string;
      state: PlayerGameStateView;
    };

    // Connect WebSocket for AgentA
    const wsUrl = `${base.replace('http', 'ws')}/ws?gameId=${created.gameId}&playerId=${created.hostPlayerId}&token=${created.hostToken}`;
    const ws = new WebSocket(wsUrl);
    const wsStates: PlayerGameStateView[] = [];
    await new Promise<void>((resolve, reject) => {
      ws.once('open', () => resolve());
      ws.once('error', reject);
    });
    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString()) as { type: string; state?: PlayerGameStateView };
      if (msg.type === 'state' && msg.state) {
        wsStates.push(msg.state);
      }
    });

    // 4. Start game -> enters BRIEFING
    const startRes = await fetch(`${base}/api/games/${created.gameId}/start`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${created.hostToken}`, 'Content-Type': 'application/json' },
      body: '{}'
    });
    expect(startRes.status).toBe(200);

    // Test long-poll /wait on AgentB while AgentB is already actionable in BRIEFING
    const waitB1 = await fetch(`${base}/api/games/${created.gameId}/wait?sinceRevision=1&timeoutSec=5`, {
      headers: { Authorization: `Bearer ${joinedB.token}` }
    });
    const waitB1Json = (await waitB1.json()) as { changed: boolean; state: PlayerGameStateView };
    expect(waitB1Json.changed).toBe(true);
    expect(waitB1Json.state.phase).toBe('BRIEFING');

    // Ready both agents in BRIEFING -> enters TRADING at node 12
    await fetch(`${base}/api/games/${created.gameId}/ready`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${created.hostToken}`, 'Content-Type': 'application/json' },
      body: '{}'
    });
    await fetch(`${base}/api/games/${created.gameId}/ready`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${joinedB.token}`, 'Content-Type': 'application/json' },
      body: '{}'
    });

    // Wait briefly for bot at node 12
    await new Promise((r) => setTimeout(r, 40));

    // Fetch AgentA state and verify TRADING node 12
    const stateARes = await fetch(`${base}/api/games/${created.gameId}/state`, {
      headers: { Authorization: `Bearer ${created.hostToken}` }
    });
    const stateA = (await stateARes.json()) as PlayerGameStateView;
    expect(stateA.phase).toBe('TRADING');
    expect(stateA.currentNode).toBe(12);

    // AgentB submits an order at node 12; AgentA starts /wait BEFORE submitting?
    // Actually test /wait unblocking: AgentA submits node 12 (ready), then AgentA waits on revision; AgentB submitting unblocks AgentA at node 11!
    const orderARes = await fetch(`${base}/api/games/${created.gameId}/orders`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${created.hostToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ orders: [{ stockId: 'TITN', quantity: 20 }], ready: true })
    });
    const orderAJson = (await orderARes.json()) as { state: PlayerGameStateView };
    const revAfterA = orderAJson.state.revision;

    // Start AgentA's long-poll wait concurrently, then have AgentB submit -> must wake AgentA at node 11
    const waitPromise = fetch(
      `${base}/api/games/${created.gameId}/wait?sinceRevision=${revAfterA}&timeoutSec=5`,
      { headers: { Authorization: `Bearer ${created.hostToken}` } }
    ).then((r) => r.json() as Promise<{ changed: boolean; timedOut: boolean; state: PlayerGameStateView }>);

    await new Promise((r) => setTimeout(r, 30));
    await fetch(`${base}/api/games/${created.gameId}/orders`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${joinedB.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ orders: [{ stockId: 'PHNT', quantity: -30 }], ready: true })
    });

    const woke = await waitPromise;
    expect(woke.changed).toBe(true);
    expect(woke.timedOut).toBe(false);
    expect(woke.state.currentNode).toBe(11);

    // CRITICAL PRIVACY CHECK: AgentA's state must NOT contain AgentB's committed PHNT order!
    const allOrdersVisibleToA = woke.state.stocks.flatMap((s) => s.yourOrders);
    expect(allOrdersVisibleToA.every((o) => o.playerId === created.hostPlayerId)).toBe(true);
    expect(woke.state.you.committedOrdersToday.every((o) => o.playerId === created.hostPlayerId)).toBe(true);

    // Play remaining nodes 11..1 via ready/ws so we reach SETTLEMENT & GAME_OVER
    for (let n = 11; n >= 1; n--) {
      await new Promise((r) => setTimeout(r, 15));
      await fetch(`${base}/api/games/${created.gameId}/ready`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${created.hostToken}`, 'Content-Type': 'application/json' },
        body: '{}'
      });
      await fetch(`${base}/api/games/${created.gameId}/ready`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${joinedB.token}`, 'Content-Type': 'application/json' },
        body: '{}'
      });
    }

    const settleRes = await fetch(`${base}/api/games/${created.gameId}/state`, {
      headers: { Authorization: `Bearer ${created.hostToken}` }
    });
    const settleState = (await settleRes.json()) as PlayerGameStateView;
    expect(settleState.phase).toBe('SETTLEMENT');
    expect(settleState.currentDayReport?.allOrders.some((o) => o.playerId === joinedB.playerId)).toBe(true);

    // Advance SETTLEMENT -> GAME_OVER
    await fetch(`${base}/api/games/${created.gameId}/ready`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${created.hostToken}`, 'Content-Type': 'application/json' },
      body: '{}'
    });
    await fetch(`${base}/api/games/${created.gameId}/ready`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${joinedB.token}`, 'Content-Type': 'application/json' },
      body: '{}'
    });

    const histRes = await fetch(`${base}/api/games/${created.gameId}/history`);
    const hist = (await histRes.json()) as { pastDays: unknown[]; finalRankings: unknown[] | null };
    expect(hist.pastDays.length).toBe(1);
    expect(hist.finalRankings?.length).toBe(3);

    // Verify WS received real-time broadcasts
    expect(wsStates.length).toBeGreaterThan(3);
    expect(wsStates[wsStates.length - 1].phase).toBe('GAME_OVER');

    ws.close();
  });
});
