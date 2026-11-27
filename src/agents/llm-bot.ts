import { AGENT_SYSTEM_PROMPT_SNIPPET } from '../shared/rules.js';
import type { OrderInput, PlayerGameStateView } from '../shared/types.js';

interface CliArgs {
  url: string;
  gameId: string;
  name: string;
  model: string;
  baseUrl: string;
  apiKey: string;
}

function parseArgs(argv: string[]): CliArgs {
  const getFlag = (flag: string): string | undefined => {
    const idx = argv.indexOf(flag);
    return idx >= 0 && idx + 1 < argv.length ? argv[idx + 1] : undefined;
  };

  return {
    url: (getFlag('--url') || process.env.YESTERDAYS_CLOSE_URL || 'http://localhost:3000').replace(/\/+$/, ''),
    gameId: getFlag('--game') || process.env.YC_GAME_ID || '',
    name: getFlag('--name') || process.env.YC_AGENT_NAME || 'LLM-Chronos',
    model: getFlag('--model') || process.env.OPENAI_MODEL || 'gpt-4o-mini',
    baseUrl: (getFlag('--openai-url') || process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, ''),
    apiKey: process.env.OPENAI_API_KEY || ''
  };
}

async function apiJson<T>(url: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(url, options);
  const data = await res.json();
  if (!res.ok) {
    throw new Error(`API ${res.status}: ${(data as { error?: string }).error || JSON.stringify(data)}`);
  }
  return data as T;
}

function buildDecisionPrompt(state: PlayerGameStateView): string {
  const stockLines = state.stocks.map((s) => {
    const edgePct = (((s.openPrice - s.currentOriginalPrice) / s.openPrice) * 100).toFixed(2);
    const anomalyText = s.anomaly
      ? `disturbance=${s.anomaly.disturbance}, activity=${s.anomaly.activity}, netFlow=${s.anomaly.netFlow}, lastNodeEcho=${s.anomaly.lastNodeEcho}`
      : 'hidden';
    return `- ${s.spec.id} (${s.spec.name}, lambda=${s.spec.lambda}, liq=${s.spec.liquidityTier}, maxOrder=${s.spec.maxOrderPerNode}, maxPos=±${s.spec.maxPosition}): open=${s.openPrice}, originalHere=${s.currentOriginalPrice} (buyEdge=${edgePct}%), originalClose=${s.originalClosePrice}, yourPos=${s.yourPosition}, anomaly=[${anomalyText}]`;
  });

  const lastDayNote =
    state.pastDays.length > 0
      ? `Last settled day (${state.pastDays[state.pastDays.length - 1].calendarLabel}): ` +
        state.pastDays[state.pastDays.length - 1].playerSummaries
          .map((p) => `${p.name}: endCash=${p.endCash} (dayPnl=${p.dayPnl}, paradoxDelta=${p.paradoxDelta})`)
          .join('; ')
      : 'No prior settled days yet.';

  return `Game State:
- Day: ${state.calendarLabel} (${state.dayIndex}/${state.totalDays})
- Current Reverse Node: ${state.currentNode} (${state.currentTimeLabel}) [12=15:00 down to 1=09:50; 0=09:30 anchor]
- Your Cash: ${state.you.cash}, GrossPos: ${state.you.grossPosition}/${state.you.maxGrossPosition}, DailyVolUsed: ${state.you.dailyVolumeUsed}/${state.you.maxDailyVolume}

Stocks:
${stockLines.join('\n')}

${lastDayNote}

Respond ONLY with strict JSON:
{
  "reasoning": "brief 1-2 sentence tactical reasoning",
  "orders": [
    { "stockId": "TITN", "quantity": 25 }
  ]
}
Use positive integer quantity to buy/cover, negative integer to sell/short, or [] to hold.`;
}

async function askLlm(args: CliArgs, state: PlayerGameStateView): Promise<{ reasoning: string; orders: OrderInput[] }> {
  const res = await fetch(`${args.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${args.apiKey}`
    },
    body: JSON.stringify({
      model: args.model,
      temperature: 0.4,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: AGENT_SYSTEM_PROMPT_SNIPPET },
        { role: 'user', content: buildDecisionPrompt(state) }
      ]
    })
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`LLM API ${res.status}: ${errText}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content || '{}';
  const parsed = JSON.parse(content) as { reasoning?: string; orders?: OrderInput[] };
  return {
    reasoning: parsed.reasoning || 'No commentary',
    orders: Array.isArray(parsed.orders) ? parsed.orders : []
  };
}

async function run() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.gameId) {
    console.error('Usage: npm run bot:llm -- --url http://localhost:3000 --game YC-XXXX --name "LLM-Alpha"');
    process.exit(1);
  }
  if (!args.apiKey) {
    console.error('Missing OPENAI_API_KEY environment variable.');
    process.exit(1);
  }

  console.log(`[LLM Bot] Joining game ${args.gameId} at ${args.url} as "${args.name}" (${args.model})...`);
  const joined = await apiJson<{ playerId: string; token: string; state: PlayerGameStateView }>(
    `${args.url}/api/games/${encodeURIComponent(args.gameId)}/join`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: args.name, kind: 'ai_agent' })
    }
  );

  const authHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${joined.token}`
  };

  let state = joined.state;
  let lastHandledRevision = -1;

  while (state.phase !== 'GAME_OVER') {
    if (state.revision !== lastHandledRevision) {
      if (state.phase === 'BRIEFING' && !state.you.ready && !state.you.bankrupt) {
        console.log(`[${state.calendarLabel}] Briefing received. Ready for 15:00.`);
        const res = await apiJson<{ state: PlayerGameStateView }>(
          `${args.url}/api/games/${encodeURIComponent(args.gameId)}/ready`,
          { method: 'POST', headers: authHeaders, body: '{}' }
        );
        state = res.state;
        lastHandledRevision = state.revision;
        continue;
      }

      if (state.phase === 'TRADING' && !state.you.ready && !state.you.bankrupt) {
        let decision = { reasoning: 'Holding due to fallback', orders: [] as OrderInput[] };
        try {
          decision = await askLlm(args, state);
        } catch (err) {
          console.error('[LLM Bot] LLM error, falling back to hold:', err);
        }

        console.log(
          `[${state.calendarLabel} | ${state.currentTimeLabel}] ${decision.reasoning} | Orders: ${JSON.stringify(decision.orders)}`
        );

        try {
          const res = await apiJson<{ state: PlayerGameStateView }>(
            `${args.url}/api/games/${encodeURIComponent(args.gameId)}/orders`,
            {
              method: 'POST',
              headers: authHeaders,
              body: JSON.stringify({ orders: decision.orders, ready: true })
            }
          );
          state = res.state;
        } catch (err) {
          console.warn('[LLM Bot] Order rejected, sending hold ready:', err);
          const res = await apiJson<{ state: PlayerGameStateView }>(
            `${args.url}/api/games/${encodeURIComponent(args.gameId)}/ready`,
            { method: 'POST', headers: authHeaders, body: '{}' }
          );
          state = res.state;
        }
        lastHandledRevision = state.revision;
        continue;
      }

      if (state.phase === 'SETTLEMENT' && !state.you.ready) {
        const summary = state.currentDayReport?.playerSummaries.find((s) => s.playerId === state.you.id);
        console.log(
          `[${state.calendarLabel} SETTLED] DayPnL=${summary?.dayPnl ?? 0}, ParadoxDelta=${summary?.paradoxDelta ?? 0}, EndCash=${summary?.endCash ?? state.you.cash}`
        );
        const res = await apiJson<{ state: PlayerGameStateView }>(
          `${args.url}/api/games/${encodeURIComponent(args.gameId)}/ready`,
          { method: 'POST', headers: authHeaders, body: '{}' }
        );
        state = res.state;
        lastHandledRevision = state.revision;
        continue;
      }
    }

    const waitRes = await apiJson<{ state: PlayerGameStateView }>(
      `${args.url}/api/games/${encodeURIComponent(args.gameId)}/wait?sinceRevision=${state.revision}&timeoutSec=25`,
      { headers: { Authorization: `Bearer ${joined.token}` } }
    );
    state = waitRes.state;
  }

  console.log('[LLM Bot] GAME OVER! Final Rankings:');
  console.table(
    (state.finalRankings || []).map((r) => ({
      rank: r.rank,
      name: r.name,
      cash: r.finalCash,
      pnl: r.totalPnl,
      style: r.style.archetypeZh
    }))
  );
}

run().catch((err) => {
  console.error('[LLM Bot] Fatal error:', err);
  process.exit(1);
});
