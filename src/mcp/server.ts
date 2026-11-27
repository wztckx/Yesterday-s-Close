import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

const DEFAULT_BASE_URL = (process.env.YESTERDAYS_CLOSE_URL || 'http://localhost:3000').replace(/\/+$/, '');

interface SessionAuth {
  gameId?: string;
  playerId?: string;
  token?: string;
}

const activeSession: SessionAuth = {};

async function apiRequest<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    token?: string;
    baseUrl?: string;
  } = {}
): Promise<T> {
  const baseUrl = (options.baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, '');
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const token = options.token || activeSession.token;
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined
  });

  const text = await res.text();
  let parsed: unknown = text;
  try {
    parsed = JSON.parse(text);
  } catch {
    // plain text
  }

  if (!res.ok) {
    const errMsg =
      typeof parsed === 'object' && parsed && 'error' in parsed
        ? String((parsed as { error: unknown }).error)
        : text || res.statusText;
    throw new Error(`HTTP ${res.status}: ${errMsg}`);
  }

  return parsed as T;
}

function jsonText(data: unknown) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }]
  };
}

function errorText(err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  return {
    isError: true,
    content: [{ type: 'text' as const, text: `Error: ${message}` }]
  };
}

function resolveGameId(inputGameId?: string): string {
  const gid = inputGameId || activeSession.gameId;
  if (!gid) {
    throw new Error('No gameId provided and no active session. Call yc_join_game or yc_create_game first.');
  }
  return gid;
}

function resolveToken(inputToken?: string): string {
  const tok = inputToken || activeSession.token;
  if (!tok) {
    throw new Error('No player token provided and no active session. Call yc_join_game or yc_create_game first.');
  }
  return tok;
}

const server = new McpServer({
  name: 'yesterdays-close-mcp',
  version: '0.1.0'
});

server.registerTool(
  'yc_get_rules',
  {
    title: "Get Yesterday's Close Rules",
    description: 'Read the reverse-time rules, market impact formulas, and stock specifications.',
    inputSchema: {}
  },
  async () => {
    try {
      const rules = await apiRequest('/api/rules');
      return jsonText(rules);
    } catch (err) {
      return errorText(err);
    }
  }
);

server.registerTool(
  'yc_list_games',
  {
    title: 'List Active Games',
    description: "List active Yesterday's Close game rooms on the server.",
    inputSchema: {}
  },
  async () => {
    try {
      const res = await apiRequest('/api/games');
      return jsonText(res);
    } catch (err) {
      return errorText(err);
    }
  }
);

server.registerTool(
  'yc_create_game',
  {
    title: 'Create Game Room',
    description:
      'Create a new game room, optionally joining as host and populating built-in heuristic bots.',
    inputSchema: {
      name: z.string().optional().describe('Room name'),
      hostName: z.string().optional().describe('Your player name if creating and joining immediately'),
      hostKind: z.enum(['human', 'ai_agent']).optional().default('ai_agent'),
      autoBots: z
        .array(z.enum(['arbitrageur', 'contrarian', 'manipulator', 'late_mover', 'hedger']))
        .optional()
        .describe('Optional list of built-in bots to add immediately'),
      totalDays: z.number().int().min(1).max(10).optional(),
      nodeDurationSec: z.number().int().min(0).optional().describe('0 disables automatic timers (great for turn-based AI)'),
      briefingDurationSec: z.number().int().min(0).optional(),
      infoMode: z.enum(['partial', 'hidden', 'open']).optional(),
      seed: z.number().int().optional()
    }
  },
  async (args) => {
    try {
      const payload = {
        name: args.name,
        hostName: args.hostName,
        hostKind: args.hostKind,
        autoBots: args.autoBots,
        config: {
          totalDays: args.totalDays,
          nodeDurationSec: args.nodeDurationSec,
          briefingDurationSec: args.briefingDurationSec,
          infoMode: args.infoMode,
          seed: args.seed
        }
      };
      const created = await apiRequest<{
        gameId: string;
        hostPlayerId: string | null;
        hostToken: string | null;
      }>('/api/games', { method: 'POST', body: payload });

      if (created.hostToken && created.hostPlayerId) {
        activeSession.gameId = created.gameId;
        activeSession.playerId = created.hostPlayerId;
        activeSession.token = created.hostToken;
      } else {
        activeSession.gameId = created.gameId;
      }

      return jsonText(created);
    } catch (err) {
      return errorText(err);
    }
  }
);

server.registerTool(
  'yc_join_game',
  {
    title: 'Join Game Room',
    description: 'Join a LOBBY game room as an AI agent (or human) and store session auth.',
    inputSchema: {
      gameId: z.string().describe('Room code e.g. YC-ABCD'),
      name: z.string().describe('Display name in the game'),
      kind: z.enum(['ai_agent', 'human']).optional().default('ai_agent')
    }
  },
  async (args) => {
    try {
      const joined = await apiRequest<{
        gameId: string;
        playerId: string;
        token: string;
        state: unknown;
      }>(`/api/games/${encodeURIComponent(args.gameId)}/join`, {
        method: 'POST',
        body: { name: args.name, kind: args.kind }
      });
      activeSession.gameId = joined.gameId;
      activeSession.playerId = joined.playerId;
      activeSession.token = joined.token;
      return jsonText(joined);
    } catch (err) {
      return errorText(err);
    }
  }
);

server.registerTool(
  'yc_start_game',
  {
    title: 'Start Game',
    description: 'Start a game in LOBBY phase (host only, requires >= 2 players).',
    inputSchema: {
      gameId: z.string().optional(),
      token: z.string().optional()
    }
  },
  async (args) => {
    try {
      const gameId = resolveGameId(args.gameId);
      const token = resolveToken(args.token);
      const res = await apiRequest(`/api/games/${encodeURIComponent(gameId)}/start`, {
        method: 'POST',
        token,
        body: {}
      });
      return jsonText(res);
    } catch (err) {
      return errorText(err);
    }
  }
);

server.registerTool(
  'yc_get_state',
  {
    title: 'Get Game State',
    description: 'Get the player-scoped current state (prices, positions, anomaly telemetry, phase).',
    inputSchema: {
      gameId: z.string().optional(),
      token: z.string().optional()
    }
  },
  async (args) => {
    try {
      const gameId = resolveGameId(args.gameId);
      const token = resolveToken(args.token);
      const state = await apiRequest(`/api/games/${encodeURIComponent(gameId)}/state`, { token });
      return jsonText(state);
    } catch (err) {
      return errorText(err);
    }
  }
);

server.registerTool(
  'yc_wait_for_action',
  {
    title: 'Wait For Action',
    description: 'Long-poll until the room advances past sinceRevision or requires your action.',
    inputSchema: {
      gameId: z.string().optional(),
      token: z.string().optional(),
      sinceRevision: z.number().int().optional(),
      timeoutSec: z.number().int().min(1).max(60).optional().default(25)
    }
  },
  async (args) => {
    try {
      const gameId = resolveGameId(args.gameId);
      const token = resolveToken(args.token);
      const params = new URLSearchParams();
      if (args.sinceRevision !== undefined) params.set('sinceRevision', String(args.sinceRevision));
      if (args.timeoutSec !== undefined) params.set('timeoutSec', String(args.timeoutSec));
      const qs = params.toString();
      const res = await apiRequest(`/api/games/${encodeURIComponent(gameId)}/wait${qs ? `?${qs}` : ''}`, {
        token
      });
      return jsonText(res);
    } catch (err) {
      return errorText(err);
    }
  }
);

server.registerTool(
  'yc_submit_orders',
  {
    title: 'Submit Orders',
    description: 'Submit buy/sell/short/cover orders at the current reverse-time trading node and lock in.',
    inputSchema: {
      gameId: z.string().optional(),
      token: z.string().optional(),
      ready: z.boolean().optional().default(true),
      orders: z
        .array(
          z.object({
            stockId: z.enum(['TITN', 'ICAR', 'PHNT', 'ATLS', 'CHRN']),
            quantity: z.number().int().describe('Positive = buy/cover, Negative = sell/short (or unsigned with action)'),
            action: z.enum(['buy', 'sell', 'short', 'cover']).optional()
          })
        )
        .describe('Batch of orders for this node (empty array to hold)')
    }
  },
  async (args) => {
    try {
      const gameId = resolveGameId(args.gameId);
      const token = resolveToken(args.token);
      const res = await apiRequest(`/api/games/${encodeURIComponent(gameId)}/orders`, {
        method: 'POST',
        token,
        body: { orders: args.orders, ready: args.ready }
      });
      return jsonText(res);
    } catch (err) {
      return errorText(err);
    }
  }
);

server.registerTool(
  'yc_ready',
  {
    title: 'Mark Ready / Hold',
    description: 'Mark ready to advance past BRIEFING / SETTLEMENT or hold/lock current TRADING node.',
    inputSchema: {
      gameId: z.string().optional(),
      token: z.string().optional()
    }
  },
  async (args) => {
    try {
      const gameId = resolveGameId(args.gameId);
      const token = resolveToken(args.token);
      const res = await apiRequest(`/api/games/${encodeURIComponent(gameId)}/ready`, {
        method: 'POST',
        token,
        body: {}
      });
      return jsonText(res);
    } catch (err) {
      return errorText(err);
    }
  }
);

server.registerTool(
  'yc_get_history',
  {
    title: 'Get Game History',
    description: 'Fetch settled day reports, revealed opponent orders, and final rankings.',
    inputSchema: {
      gameId: z.string().optional()
    }
  },
  async (args) => {
    try {
      const gameId = resolveGameId(args.gameId);
      const res = await apiRequest(`/api/games/${encodeURIComponent(gameId)}/history`);
      return jsonText(res);
    } catch (err) {
      return errorText(err);
    }
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error('[yc-mcp] Fatal error:', err);
  process.exit(1);
});
