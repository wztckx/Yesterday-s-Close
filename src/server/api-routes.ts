import type { IncomingMessage, ServerResponse } from 'node:http';
import { STOCKS } from '../shared/constants.js';
import { AGENT_SYSTEM_PROMPT_SNIPPET, RULES_MARKDOWN } from '../shared/rules.js';
import type { BotArchetype, OrderInput, PlayerKind, RoomConfig } from '../shared/types.js';
import { buildOpenApiSpec } from './openapi.js';
import { RoomError, type RoomManager } from './room-manager.js';

function sendJson(res: ServerResponse, statusCode: number, data: unknown): void {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Player-Token'
  });
  res.end(body);
}

function sendText(res: ServerResponse, statusCode: number, text: string, contentType = 'text/markdown; charset=utf-8'): void {
  res.writeHead(statusCode, {
    'Content-Type': contentType,
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Player-Token'
  });
  res.end(text);
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > 1024 * 1024) {
      throw new RoomError(413, 'Request body too large.');
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new RoomError(400, 'Request JSON body must be an object.');
    }
    return parsed as Record<string, unknown>;
  } catch (err) {
    if (err instanceof RoomError) throw err;
    throw new RoomError(400, 'Invalid JSON body.');
  }
}

function extractToken(req: IncomingMessage, url: URL, body?: Record<string, unknown>): string | undefined {
  const auth = req.headers.authorization;
  if (auth && auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  const headerToken = req.headers['x-player-token'];
  if (typeof headerToken === 'string' && headerToken.trim()) {
    return headerToken.trim();
  }
  const queryToken = url.searchParams.get('token');
  if (queryToken && queryToken.trim()) {
    return queryToken.trim();
  }
  if (body && typeof body.token === 'string' && body.token.trim()) {
    return body.token.trim();
  }
  return undefined;
}

export async function handleApiRequest(
  req: IncomingMessage,
  res: ServerResponse,
  roomManager: RoomManager
): Promise<boolean> {
  const hostHeader = req.headers.host || 'localhost:3000';
  const url = new URL(req.url || '/', `http://${hostHeader}`);
  const pathname = url.pathname;

  if (!pathname.startsWith('/api')) {
    return false;
  }

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Player-Token'
    });
    res.end();
    return true;
  }

  try {
    if (req.method === 'GET' && pathname === '/api/health') {
      sendJson(res, 200, { status: 'ok', service: 'yesterdays-close', version: '0.1.0' });
      return true;
    }

    if (req.method === 'GET' && pathname === '/api/rules') {
      sendJson(res, 200, {
        title: "Yesterday's Close (《昨日收盘》)",
        stocks: STOCKS,
        rulesMarkdown: RULES_MARKDOWN,
        agentPromptSnippet: AGENT_SYSTEM_PROMPT_SNIPPET
      });
      return true;
    }

    if (req.method === 'GET' && pathname === '/api/agent-guide') {
      const origin = `${url.protocol}//${url.host}`;
      const guide = `# Yesterday's Close — AI Agent Quickstart\n\nBase URL: \`${origin}\`\n\n## REST Loop\n1. \`GET /api/games\` or \`POST /api/games\`\n2. \`POST /api/games/:id/join\` with \`{ "name": "MyAgent", "kind": "ai_agent" }\` -> save \`token\`\n3. Wait for turn: \`GET /api/games/:id/wait?sinceRevision=<rev>&timeoutSec=25\` (with \`Authorization: Bearer <token>\`)\n4. Submit orders during \`TRADING\`: \`POST /api/games/:id/orders\` with \`{ "orders": [{ "stockId": "TITN", "quantity": 25 }], "ready": true }\`\n5. Advance past \`BRIEFING\` / \`SETTLEMENT\`: \`POST /api/games/:id/ready\`\n\n## OpenAPI & Tool Schema\n\`GET ${origin}/api/openapi.json\` (includes \`x-openai-tools\` for LLM function calling).\n\n${AGENT_SYSTEM_PROMPT_SNIPPET}\n`;
      sendText(res, 200, guide);
      return true;
    }

    if (req.method === 'GET' && pathname === '/api/openapi.json') {
      const origin = `${url.protocol}//${url.host}`;
      sendJson(res, 200, buildOpenApiSpec(origin));
      return true;
    }

    if (req.method === 'GET' && pathname === '/api/games') {
      sendJson(res, 200, { games: roomManager.listGames() });
      return true;
    }

    if (req.method === 'POST' && pathname === '/api/games') {
      const body = await readJsonBody(req);
      const created = roomManager.createGame({
        name: typeof body.name === 'string' ? body.name : undefined,
        config: (body.config as Partial<RoomConfig> | undefined) ?? undefined,
        hostName: typeof body.hostName === 'string' ? body.hostName : undefined,
        hostKind: (body.hostKind as PlayerKind | undefined) ?? undefined,
        autoBots: Array.isArray(body.autoBots) ? (body.autoBots as BotArchetype[]) : undefined
      });
      sendJson(res, 201, created);
      return true;
    }

    // Match /api/games/:id/...
    const match = pathname.match(/^\/api\/games\/([^/]+)(?:\/(.*))?$/);
    if (!match) {
      sendJson(res, 404, { error: 'Not found' });
      return true;
    }

    const gameId = decodeURIComponent(match[1]);
    const subPath = match[2] || '';

    if (req.method === 'POST' && subPath === 'join') {
      const body = await readJsonBody(req);
      const name = typeof body.name === 'string' ? body.name : '';
      const kind = (body.kind as PlayerKind | undefined) ?? 'human';
      if (kind !== 'human' && kind !== 'ai_agent') {
        throw new RoomError(400, "Join kind must be 'human' or 'ai_agent'.");
      }
      const joined = roomManager.joinGame(gameId, name, kind);
      sendJson(res, 200, joined);
      return true;
    }

    if (req.method === 'POST' && subPath === 'bots') {
      const body = await readJsonBody(req);
      const archetype = (typeof body.archetype === 'string' ? body.archetype : 'arbitrageur') as BotArchetype;
      const name = typeof body.name === 'string' ? body.name : undefined;
      const bot = roomManager.addBot(gameId, archetype, name);
      sendJson(res, 200, { bot, stateChanged: true });
      return true;
    }

    const playerDeleteMatch = subPath.match(/^players\/([^/]+)$/);
    if (req.method === 'DELETE' && playerDeleteMatch) {
      const targetPlayerId = decodeURIComponent(playerDeleteMatch[1]);
      const token = extractToken(req, url);
      roomManager.removePlayer(gameId, targetPlayerId, token);
      sendJson(res, 200, { removed: targetPlayerId });
      return true;
    }

    if (req.method === 'POST' && subPath === 'start') {
      const body = await readJsonBody(req);
      const token = extractToken(req, url, body);
      const state = roomManager.startGame(gameId, token);
      sendJson(res, 200, { state });
      return true;
    }

    if (req.method === 'GET' && subPath === 'state') {
      const token = extractToken(req, url);
      if (!token) {
        throw new RoomError(401, 'Missing player token (Authorization: Bearer <token> or X-Player-Token).');
      }
      const state = roomManager.getStateByToken(gameId, token);
      sendJson(res, 200, state);
      return true;
    }

    if (req.method === 'GET' && subPath === 'wait') {
      const token = extractToken(req, url);
      if (!token) {
        throw new RoomError(401, 'Missing player token.');
      }
      const sinceRaw = url.searchParams.get('sinceRevision');
      const sinceRevision = sinceRaw !== null && sinceRaw !== '' ? Number(sinceRaw) : undefined;
      if (sinceRevision !== undefined && (!Number.isFinite(sinceRevision) || !Number.isInteger(sinceRevision))) {
        throw new RoomError(400, 'sinceRevision must be an integer.');
      }
      const timeoutRaw = url.searchParams.get('timeoutSec');
      const timeoutSec = timeoutRaw !== null && timeoutRaw !== '' ? Number(timeoutRaw) : 25;
      const result = await roomManager.waitForAction(gameId, token, sinceRevision, timeoutSec);
      sendJson(res, 200, result);
      return true;
    }

    if (req.method === 'POST' && subPath === 'orders') {
      const body = await readJsonBody(req);
      const token = extractToken(req, url, body);
      if (!token) {
        throw new RoomError(401, 'Missing player token.');
      }
      const orders = body.orders as OrderInput[];
      const ready = typeof body.ready === 'boolean' ? body.ready : true;
      const result = roomManager.submitOrders(gameId, token, orders, ready);
      sendJson(res, 200, result);
      return true;
    }

    if (req.method === 'POST' && subPath === 'briefing-choice') {
      const body = await readJsonBody(req);
      const token = extractToken(req, url, body);
      if (!token) {
        throw new RoomError(401, 'Missing player token.');
      }
      const leverage = typeof body.leverage === 'number' ? body.leverage : undefined;
      const augmentId = typeof body.augmentId === 'string' ? body.augmentId : undefined;
      const state = roomManager.submitBriefingChoice(gameId, token, { leverage, augmentId });
      sendJson(res, 200, { state });
      return true;
    }

    if (req.method === 'POST' && subPath === 'ready') {
      const body = await readJsonBody(req);
      const token = extractToken(req, url, body);
      if (!token) {
        throw new RoomError(401, 'Missing player token.');
      }
      const state = roomManager.setReady(gameId, token);
      sendJson(res, 200, { state });
      return true;
    }

    if (req.method === 'GET' && subPath === 'history') {
      const history = roomManager.getHistory(gameId);
      sendJson(res, 200, history);
      return true;
    }

    sendJson(res, 404, { error: 'Unknown API endpoint.' });
    return true;
  } catch (err) {
    if (err instanceof RoomError) {
      sendJson(res, err.statusCode, { error: err.message });
      return true;
    }
    const msg = err instanceof Error ? err.message : 'Internal server error';
    sendJson(res, 500, { error: msg });
    return true;
  }
}
