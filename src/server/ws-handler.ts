import type { Server as HttpServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import type { BotArchetype, OrderInput } from '../shared/types.js';
import { RoomError, type RoomManager } from './room-manager.js';

interface WsMessage {
  type: string;
  orders?: OrderInput[];
  ready?: boolean;
  archetype?: BotArchetype;
  name?: string;
  playerId?: string;
  leverage?: number;
  augmentId?: string;
}

export function attachWebSocketHandler(server: HttpServer, roomManager: RoomManager): WebSocketServer {
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws: WebSocket, req) => {
    const hostHeader = req.headers.host || 'localhost:3000';
    const url = new URL(req.url || '/ws', `http://${hostHeader}`);
    const gameId = url.searchParams.get('gameId') || '';
    const token = url.searchParams.get('token') || '';
    const playerIdParam = url.searchParams.get('playerId') || undefined;

    let playerId = '';
    try {
      const player = roomManager.authenticate(gameId, token, playerIdParam);
      playerId = player.id;
    } catch (err) {
      const msg = err instanceof RoomError ? err.message : 'Unauthorized WebSocket connection.';
      ws.send(JSON.stringify({ type: 'error', error: msg }));
      ws.close(4001, msg);
      return;
    }

    roomManager.setPlayerConnected(gameId, playerId, true);

    const pushState = (eventType: 'state' | 'timer' = 'state') => {
      if (ws.readyState !== WebSocket.OPEN) return;
      try {
        const state = roomManager.getStateForPlayer(gameId, playerId);
        ws.send(JSON.stringify({ type: eventType, state }));
      } catch {
        // Room or player removed
      }
    };

    const unsubscribe = roomManager.subscribeWs(gameId, (_room, eventType) => {
      pushState(eventType);
    });

    // Send immediate initial snapshot
    pushState('state');

    ws.on('message', (rawData) => {
      try {
        const msg = JSON.parse(rawData.toString()) as WsMessage;
        switch (msg.type) {
          case 'ping':
            ws.send(JSON.stringify({ type: 'pong' }));
            break;
          case 'orders':
            roomManager.submitOrders(
              gameId,
              token,
              Array.isArray(msg.orders) ? msg.orders : [],
              typeof msg.ready === 'boolean' ? msg.ready : true
            );
            break;
          case 'briefing_choice':
            roomManager.submitBriefingChoice(gameId, token, {
              leverage: typeof msg.leverage === 'number' ? msg.leverage : undefined,
              augmentId: typeof msg.augmentId === 'string' ? msg.augmentId : undefined
            });
            break;
          case 'ready':
            roomManager.setReady(gameId, token);
            break;
          case 'start':
            roomManager.startGame(gameId, token);
            break;
          case 'add_bot':
            roomManager.addBot(gameId, msg.archetype ?? 'arbitrageur', msg.name);
            break;
          case 'remove_player':
            if (msg.playerId) {
              roomManager.removePlayer(gameId, msg.playerId, token);
            }
            break;
          default:
            ws.send(JSON.stringify({ type: 'error', error: `Unknown WS command: ${msg.type}` }));
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Invalid WS payload';
        ws.send(JSON.stringify({ type: 'error', error: message }));
      }
    });

    ws.on('close', () => {
      unsubscribe();
      roomManager.setPlayerConnected(gameId, playerId, false);
    });
  });

  return wss;
}
