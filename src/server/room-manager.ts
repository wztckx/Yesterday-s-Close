import crypto from 'node:crypto';
import { pickDayAugmentTier, rollAugmentChoicesForPlayer } from '../shared/augments.js';
import {
  BOT_ARCHETYPE_META,
  DEFAULT_FORWARD_BOT_COUNT,
  INITIAL_CASH,
  MAX_TRADING_NODE,
  MIN_TRADING_NODE,
  RETAIL_HERD_META,
  STOCKS,
  TIME_NODES,
  getDayLabel
} from '../shared/constants.js';
import {
  classifyPlayerArchetype,
  computeAnomalyTelemetry,
  getEffectivePortfolioLimits,
  reconstructDay,
  round2,
  validateOrderBatch
} from '../shared/engine.js';
import { createRng, generateDayMarket } from '../shared/market-gen.js';
import type {
  AugmentSpec,
  BotArchetype,
  CommittedOrder,
  DayReport,
  FinalRankingEntry,
  GameListItem,
  GamePhase,
  GeneratedDayMarket,
  LeverageLevel,
  OpenModeNodeTelemetry,
  OrderInput,
  PlayerGameStateView,
  PlayerKind,
  PlayerPublicInfo,
  RoomConfig,
  StockStateView
} from '../shared/types.js';
import { decideBotOrders } from './bots/heuristic-bots.js';

interface InternalPlayer {
  id: string;
  token: string;
  name: string;
  kind: PlayerKind;
  botArchetype?: BotArchetype;
  botRng?: () => number;
  leverage: LeverageLevel;
  offeredAugments: AugmentSpec[];
  selectedAugment: AugmentSpec | null;
  cash: number;
  bankrupt: boolean;
  ready: boolean;
  isHost: boolean;
  connected: boolean;
  positions: Record<string, number>;
  dailyVolumeUsed: number;
}

interface Waiter {
  playerId: string;
  sinceRevision: number;
  resolve: (result: { changed: boolean; timedOut: boolean; state: PlayerGameStateView }) => void;
  timer: NodeJS.Timeout;
}

export interface GameRoom {
  gameId: string;
  name: string;
  config: RoomConfig;
  seed: number;
  phase: GamePhase;
  revision: number;
  dayIndex: number;
  currentNode: number;
  timeRemainingSec: number | null;
  players: Map<string, InternalPlayer>;
  dayMarkets: Map<number, GeneratedDayMarket>;
  currentDayOrders: CommittedOrder[];
  pastDays: DayReport[];
  currentDayReport: DayReport | null;
  finalRankings: FinalRankingEntry[] | null;
  tickInterval: NodeJS.Timeout | null;
  botTimer: NodeJS.Timeout | null;
  wsSubscribers: Set<(room: GameRoom, eventType: 'state' | 'timer') => void>;
  waiters: Set<Waiter>;
}

export interface CreateGameOptions {
  name?: string;
  config?: Partial<RoomConfig>;
  hostName?: string;
  hostKind?: PlayerKind;
  autoBots?: BotArchetype[];
}

export interface JoinGameResult {
  gameId: string;
  playerId: string;
  token: string;
  state: PlayerGameStateView;
}

function emptyPositions(): Record<string, number> {
  const pos: Record<string, number> = {};
  for (const s of STOCKS) pos[s.id] = 0;
  return pos;
}

function makeRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = 'YC-';
  for (let i = 0; i < 4; i++) {
    code += chars[crypto.randomInt(0, chars.length)];
  }
  return code;
}

export class RoomManager {
  private rooms = new Map<string, GameRoom>();

  public createGame(opts: CreateGameOptions = {}): {
    gameId: string;
    hostPlayerId: string | null;
    hostToken: string | null;
    state: PlayerGameStateView | null;
    listItem: GameListItem;
  } {
    let gameId = makeRoomCode();
    while (this.rooms.has(gameId)) {
      gameId = makeRoomCode();
    }

    const seed =
      opts.config?.seed !== undefined && Number.isFinite(opts.config.seed)
        ? Math.trunc(opts.config.seed)
        : crypto.randomInt(1, 2_000_000_000);

    const config: RoomConfig = {
      totalDays: Math.min(10, Math.max(1, Math.trunc(opts.config?.totalDays ?? 5))),
      nodeDurationSec: Math.max(0, Math.trunc(opts.config?.nodeDurationSec ?? 18)),
      briefingDurationSec: Math.max(0, Math.trunc(opts.config?.briefingDurationSec ?? 12)),
      infoMode: opts.config?.infoMode ?? 'partial',
      seed,
      maxPlayers: Math.min(12, Math.max(2, Math.trunc(opts.config?.maxPlayers ?? 8))),
      enableForwardBots: opts.config?.enableForwardBots ?? true,
      enableRetailHerd: opts.config?.enableRetailHerd ?? true,
      forwardBotCount: Math.min(
        8,
        Math.max(0, Math.trunc(opts.config?.forwardBotCount ?? DEFAULT_FORWARD_BOT_COUNT))
      )
    };

    const room: GameRoom = {
      gameId,
      name: opts.name?.trim() || `TIMELINE // ${gameId}`,
      config,
      seed,
      phase: 'LOBBY',
      revision: 1,
      dayIndex: 0,
      currentNode: MAX_TRADING_NODE,
      timeRemainingSec: null,
      players: new Map(),
      dayMarkets: new Map(),
      currentDayOrders: [],
      pastDays: [],
      currentDayReport: null,
      finalRankings: null,
      tickInterval: null,
      botTimer: null,
      wsSubscribers: new Set(),
      waiters: new Set()
    };

    this.rooms.set(gameId, room);

    let hostPlayerId: string | null = null;
    let hostToken: string | null = null;
    if (opts.hostName && opts.hostName.trim().length > 0) {
      const joined = this.joinGame(gameId, opts.hostName.trim(), opts.hostKind ?? 'human');
      hostPlayerId = joined.playerId;
      hostToken = joined.token;
    }

    if (Array.isArray(opts.autoBots)) {
      for (const arch of opts.autoBots) {
        if (room.players.size < room.config.maxPlayers) {
          this.addBot(gameId, arch);
        }
      }
    }

    return {
      gameId,
      hostPlayerId,
      hostToken,
      state: hostPlayerId ? this.getStateForPlayer(gameId, hostPlayerId) : null,
      listItem: this.toListItem(room)
    };
  }

  public listGames(): GameListItem[] {
    return Array.from(this.rooms.values()).map((r) => this.toListItem(r));
  }

  public getRoom(gameId: string): GameRoom {
    const room = this.rooms.get(gameId);
    if (!room) {
      throw new RoomError(404, `Game room '${gameId}' not found.`);
    }
    return room;
  }

  public joinGame(gameId: string, name: string, kind: PlayerKind = 'human'): JoinGameResult {
    const room = this.getRoom(gameId);
    if (room.phase !== 'LOBBY') {
      throw new RoomError(409, 'Cannot join after the game has already started.');
    }
    if (room.players.size >= room.config.maxPlayers) {
      throw new RoomError(409, 'Room is full.');
    }
    const cleanName = name.trim();
    if (!cleanName) {
      throw new RoomError(400, 'Player name cannot be empty.');
    }

    const playerId = `p_${crypto.randomBytes(4).toString('hex')}`;
    const token = crypto.randomBytes(18).toString('hex');
    const isHost = !Array.from(room.players.values()).some((p) => p.isHost);

    const player: InternalPlayer = {
      id: playerId,
      token,
      name: cleanName,
      kind,
      leverage: 1,
      offeredAugments: [],
      selectedAugment: null,
      cash: INITIAL_CASH,
      bankrupt: false,
      ready: false,
      isHost,
      connected: true,
      positions: emptyPositions(),
      dailyVolumeUsed: 0
    };

    room.players.set(playerId, player);
    this.bumpRevision(room);

    return {
      gameId,
      playerId,
      token,
      state: this.buildPlayerStateView(room, player)
    };
  }

  public addBot(gameId: string, archetype: BotArchetype = 'arbitrageur', customName?: string): PlayerPublicInfo {
    const room = this.getRoom(gameId);
    if (room.phase !== 'LOBBY') {
      throw new RoomError(409, 'Bots can only be added in the LOBBY.');
    }
    if (room.players.size >= room.config.maxPlayers) {
      throw new RoomError(409, 'Room is full.');
    }
    const meta = BOT_ARCHETYPE_META[archetype];
    if (!meta) {
      throw new RoomError(400, `Unknown bot archetype: ${archetype}`);
    }

    const existingSame = Array.from(room.players.values()).filter((p) => p.botArchetype === archetype).length;
    const baseName = customName?.trim() || (existingSame === 0 ? meta.name : `${meta.name}-${existingSame + 1}`);
    const playerId = `bot_${crypto.randomBytes(4).toString('hex')}`;
    const token = crypto.randomBytes(12).toString('hex');
    const botSeed = (room.seed ^ Math.imul(room.players.size + 1, 0x85ebca6b)) >>> 0;

    const bot: InternalPlayer = {
      id: playerId,
      token,
      name: baseName,
      kind: 'bot',
      botArchetype: archetype,
      botRng: createRng(botSeed),
      leverage: 1,
      offeredAugments: [],
      selectedAugment: null,
      cash: INITIAL_CASH,
      bankrupt: false,
      ready: true,
      isHost: false,
      connected: true,
      positions: emptyPositions(),
      dailyVolumeUsed: 0
    };

    room.players.set(playerId, bot);
    this.bumpRevision(room);
    return this.toPublicPlayer(bot);
  }

  public removePlayer(gameId: string, targetPlayerId: string, requesterToken?: string): void {
    const room = this.getRoom(gameId);
    if (room.phase !== 'LOBBY') {
      throw new RoomError(409, 'Players can only be removed in the LOBBY.');
    }
    const target = room.players.get(targetPlayerId);
    if (!target) {
      throw new RoomError(404, `Player '${targetPlayerId}' not found.`);
    }
    if (requesterToken) {
      const requester = this.findPlayerByToken(room, requesterToken);
      if (!requester.isHost && requester.id !== targetPlayerId && target.kind !== 'bot') {
        throw new RoomError(403, 'Only the host can remove other players.');
      }
    }

    const wasHost = target.isHost;
    room.players.delete(targetPlayerId);
    if (wasHost) {
      const nextHost = Array.from(room.players.values()).find((p) => p.kind !== 'bot') ??
        Array.from(room.players.values())[0];
      if (nextHost) nextHost.isHost = true;
    }
    this.bumpRevision(room);
  }

  public authenticate(gameId: string, token: string, expectedPlayerId?: string): InternalPlayer {
    const room = this.getRoom(gameId);
    const player = this.findPlayerByToken(room, token);
    if (expectedPlayerId && player.id !== expectedPlayerId) {
      throw new RoomError(403, 'Token does not match playerId.');
    }
    return player;
  }

  public startGame(gameId: string, token?: string): PlayerGameStateView {
    const room = this.getRoom(gameId);
    if (room.phase !== 'LOBBY') {
      throw new RoomError(409, 'Game has already started.');
    }
    if (room.players.size < 2) {
      throw new RoomError(400, 'At least 2 players are required to start a game.');
    }
    let actor: InternalPlayer | undefined;
    if (token) {
      actor = this.findPlayerByToken(room, token);
      if (!actor.isHost) {
        throw new RoomError(403, 'Only the host can start the game.');
      }
    } else {
      actor = Array.from(room.players.values())[0];
    }

    this.enterDayBriefing(room, 1);
    return this.buildPlayerStateView(room, actor);
  }

  public submitOrders(
    gameId: string,
    token: string,
    orders: OrderInput[],
    ready = true
  ): { committed: CommittedOrder[]; state: PlayerGameStateView } {
    const room = this.getRoom(gameId);
    const player = this.findPlayerByToken(room, token);
    if (room.phase !== 'TRADING') {
      throw new RoomError(409, `Cannot submit orders during phase ${room.phase}.`);
    }
    if (player.bankrupt) {
      throw new RoomError(403, 'Bankrupt players cannot submit orders.');
    }
    if (player.ready) {
      throw new RoomError(409, `Player already locked node ${room.currentNode}.`);
    }

    const validation = validateOrderBatch({
      orders,
      positions: player.positions,
      dailyVolumeUsed: player.dailyVolumeUsed,
      bankrupt: player.bankrupt,
      leverage: player.leverage,
      augment: player.selectedAugment
    });
    if (!validation.valid) {
      throw new RoomError(400, validation.error);
    }

    const nodeTime = TIME_NODES[room.currentNode].time;
    const committed: CommittedOrder[] = [];

    for (const item of validation.normalized) {
      const order: CommittedOrder = {
        id: `ord_${crypto.randomBytes(5).toString('hex')}`,
        playerId: player.id,
        playerName: player.name,
        stockId: item.stockId,
        node: room.currentNode,
        time: nodeTime,
        quantity: item.quantity
      };
      room.currentDayOrders.push(order);
      player.positions[item.stockId] = (player.positions[item.stockId] ?? 0) + item.quantity;
      player.dailyVolumeUsed += Math.abs(item.quantity);
      committed.push(order);
    }

    if (ready) {
      player.ready = true;
    }

    this.bumpRevision(room);
    this.checkAdvanceIfAllReady(room);

    return {
      committed,
      state: this.buildPlayerStateView(room, player)
    };
  }

  public submitBriefingChoice(
    gameId: string,
    token: string,
    choice: { leverage?: number; augmentId?: string }
  ): PlayerGameStateView {
    const room = this.getRoom(gameId);
    const player = this.findPlayerByToken(room, token);

    if (room.phase !== 'BRIEFING') {
      throw new RoomError(409, `Briefing choices can only be changed during BRIEFING (current: ${room.phase}).`);
    }
    if (player.bankrupt) {
      throw new RoomError(403, 'Bankrupt players cannot modify briefing choices.');
    }

    if (choice.augmentId !== undefined) {
      const matched = player.offeredAugments.find((a) => a.id === choice.augmentId);
      if (!matched) {
        throw new RoomError(400, `Augment '${choice.augmentId}' is not among today's offered choices.`);
      }
      player.selectedAugment = matched;
    }

    const maxLev: LeverageLevel = player.selectedAugment?.modifiers.unlock4xLeverage ? 4 : 3;

    if (choice.leverage !== undefined) {
      const lev = Math.trunc(choice.leverage);
      if (!Number.isFinite(lev) || lev < 1 || lev > maxLev) {
        throw new RoomError(400, `Leverage must be an integer between 1 and ${maxLev}.`);
      }
      player.leverage = lev as LeverageLevel;
    } else if (player.leverage > maxLev) {
      player.leverage = maxLev;
    }

    this.bumpRevision(room);
    return this.buildPlayerStateView(room, player);
  }

  public setReady(gameId: string, token: string): PlayerGameStateView {
    const room = this.getRoom(gameId);
    const player = this.findPlayerByToken(room, token);

    if (room.phase === 'LOBBY' || room.phase === 'GAME_OVER') {
      throw new RoomError(409, `Ready is not applicable in phase ${room.phase}.`);
    }

    player.ready = true;
    this.bumpRevision(room);
    this.checkAdvanceIfAllReady(room);

    return this.buildPlayerStateView(room, player);
  }

  public getStateForPlayer(gameId: string, playerId: string): PlayerGameStateView {
    const room = this.getRoom(gameId);
    const player = room.players.get(playerId);
    if (!player) {
      throw new RoomError(404, `Player '${playerId}' not found in room '${gameId}'.`);
    }
    return this.buildPlayerStateView(room, player);
  }

  public getStateByToken(gameId: string, token: string): PlayerGameStateView {
    const room = this.getRoom(gameId);
    const player = this.findPlayerByToken(room, token);
    return this.buildPlayerStateView(room, player);
  }

  public getHistory(gameId: string): { gameId: string; pastDays: DayReport[]; finalRankings: FinalRankingEntry[] | null } {
    const room = this.getRoom(gameId);
    return {
      gameId: room.gameId,
      pastDays: room.pastDays,
      finalRankings: room.finalRankings
    };
  }

  public async waitForAction(
    gameId: string,
    token: string,
    sinceRevision?: number,
    timeoutSec = 25
  ): Promise<{ changed: boolean; timedOut: boolean; state: PlayerGameStateView }> {
    const room = this.getRoom(gameId);
    const player = this.findPlayerByToken(room, token);
    const clampedTimeout = Math.min(60, Math.max(1, Number.isFinite(timeoutSec) ? timeoutSec : 25));

    const actionableNow = this.isActionableForPlayer(room, player);
    if (
      room.phase === 'GAME_OVER' ||
      (sinceRevision === undefined && actionableNow) ||
      (sinceRevision !== undefined && room.revision > sinceRevision && (actionableNow || room.phase === 'SETTLEMENT'))
    ) {
      return {
        changed: sinceRevision === undefined ? true : room.revision > sinceRevision,
        timedOut: false,
        state: this.buildPlayerStateView(room, player)
      };
    }

    const effectiveSince = sinceRevision ?? room.revision;

    return new Promise((resolve) => {
      const waiter: Waiter = {
        playerId: player.id,
        sinceRevision: effectiveSince,
        resolve,
        timer: setTimeout(() => {
          room.waiters.delete(waiter);
          resolve({
            changed: room.revision > effectiveSince,
            timedOut: true,
            state: this.buildPlayerStateView(room, player)
          });
        }, clampedTimeout * 1000)
      };
      room.waiters.add(waiter);
    });
  }

  public subscribeWs(
    gameId: string,
    fn: (room: GameRoom, eventType: 'state' | 'timer') => void
  ): () => void {
    const room = this.getRoom(gameId);
    room.wsSubscribers.add(fn);
    return () => {
      room.wsSubscribers.delete(fn);
    };
  }

  public setPlayerConnected(gameId: string, playerId: string, connected: boolean): void {
    const room = this.rooms.get(gameId);
    if (!room) return;
    const p = room.players.get(playerId);
    if (!p) return;
    if (p.connected !== connected) {
      p.connected = connected;
      this.bumpRevision(room);
    }
  }

  public shutdown(): void {
    for (const room of this.rooms.values()) {
      this.clearTimers(room);
      for (const waiter of room.waiters) {
        clearTimeout(waiter.timer);
      }
      room.waiters.clear();
    }
    this.rooms.clear();
  }

  // --- Internal State Transitions ---

  private findPlayerByToken(room: GameRoom, token: string): InternalPlayer {
    for (const player of room.players.values()) {
      if (player.token === token) return player;
    }
    throw new RoomError(401, 'Invalid player token.');
  }

  private enterDayBriefing(room: GameRoom, dayIndex: number): void {
    this.clearTimers(room);
    room.phase = 'BRIEFING';
    room.dayIndex = dayIndex;
    room.currentNode = MAX_TRADING_NODE;
    room.currentDayOrders = [];
    room.currentDayReport = null;

    if (!room.dayMarkets.has(dayIndex)) {
      const fwdCount = room.config.enableForwardBots === false ? 0 : (room.config.forwardBotCount ?? DEFAULT_FORWARD_BOT_COUNT);
      room.dayMarkets.set(dayIndex, generateDayMarket(room.seed, dayIndex, fwdCount));
    }

    const tier = pickDayAugmentTier(room.seed, dayIndex, room.config.totalDays);

    let seatIdx = 0;
    for (const p of room.players.values()) {
      p.positions = emptyPositions();
      p.dailyVolumeUsed = 0;
      p.offeredAugments = rollAugmentChoicesForPlayer(room.seed, dayIndex, `seat_${seatIdx}_${p.name}`, tier);
      seatIdx += 1;
      p.selectedAugment = p.offeredAugments[0] ?? null;
      p.leverage = 1;

      if (p.kind === 'bot' && !p.bankrupt) {
        const rng = p.botRng ?? Math.random;
        // Bot picks an augment and leverage aligned with its archetype
        if (p.offeredAugments.length > 0) {
          p.selectedAugment = p.offeredAugments[Math.floor(rng() * p.offeredAugments.length)];
        }
        const arch = p.botArchetype ?? 'arbitrageur';
        const maxLev: LeverageLevel = p.selectedAugment?.modifiers.unlock4xLeverage ? 4 : 3;
        if (arch === 'hedger' || arch === 'arbitrageur') {
          p.leverage = rng() < 0.7 ? 1 : 2;
        } else if (arch === 'manipulator' || arch === 'chaos_gambler' || arch === 'dawn_ambusher') {
          p.leverage = (Math.min(maxLev, rng() < 0.5 ? 2 : 3) as LeverageLevel);
        } else {
          p.leverage = rng() < 0.45 ? 1 : 2;
        }
      }

      p.ready = p.kind === 'bot' || p.bankrupt;
    }

    room.timeRemainingSec = room.config.briefingDurationSec > 0 ? room.config.briefingDurationSec : null;
    this.startRoomTicker(room);
    this.bumpRevision(room);
    this.checkAdvanceIfAllReady(room);
  }

  private enterTrading(room: GameRoom): void {
    this.clearTimers(room);
    room.phase = 'TRADING';
    room.currentNode = MAX_TRADING_NODE;
    this.prepareNodeReadyFlags(room);
    room.timeRemainingSec = room.config.nodeDurationSec > 0 ? room.config.nodeDurationSec : null;
    this.startRoomTicker(room);
    this.bumpRevision(room);
    this.scheduleBots(room);
  }

  private advanceNodeOrSettle(room: GameRoom): void {
    if (room.phase !== 'TRADING') return;

    if (room.currentNode > MIN_TRADING_NODE) {
      room.currentNode -= 1;
      this.prepareNodeReadyFlags(room);
      room.timeRemainingSec = room.config.nodeDurationSec > 0 ? room.config.nodeDurationSec : null;
      this.bumpRevision(room);
      this.scheduleBots(room);
    } else {
      this.enterSettlement(room);
    }
  }

  private enterSettlement(room: GameRoom): void {
    this.clearTimers(room);
    room.phase = 'SETTLEMENT';
    room.currentNode = 0;
    room.timeRemainingSec = null;

    const market = room.dayMarkets.get(room.dayIndex)!;
    const originalPricesByStock: Record<string, number[]> = {};
    const substepPricesByStock: Record<string, number[]> = {};
    for (const stock of STOCKS) {
      originalPricesByStock[stock.id] = market.stocks[stock.id].prices;
      substepPricesByStock[stock.id] = market.stocks[stock.id].substepPrices;
    }

    const report = reconstructDay({
      dayIndex: room.dayIndex,
      calendarLabel: getDayLabel(room.dayIndex, room.config.totalDays),
      originalPricesByStock,
      substepPricesByStock,
      orders: room.currentDayOrders,
      players: Array.from(room.players.values()).map((p) => ({
        id: p.id,
        name: p.name,
        kind: p.kind,
        cash: p.cash,
        bankrupt: p.bankrupt,
        leverage: p.leverage,
        augment: p.selectedAugment
      })),
      forwardBots: room.config.enableForwardBots === false ? [] : market.forwardBots,
      enableRetailHerd: room.config.enableRetailHerd !== false,
      seed: room.seed,
      marketEvent: market.marketEvent
    });

    for (const summary of report.playerSummaries) {
      const p = room.players.get(summary.playerId);
      if (p) {
        p.cash = summary.endCash;
        p.bankrupt = summary.bankrupt;
      }
    }

    room.currentDayReport = report;
    room.pastDays.push(report);

    for (const p of room.players.values()) {
      p.ready = p.kind === 'bot';
    }

    this.bumpRevision(room);
    this.checkAdvanceIfAllReady(room);
  }

  private enterGameOver(room: GameRoom): void {
    this.clearTimers(room);
    room.phase = 'GAME_OVER';
    room.timeRemainingSec = null;

    const playersList = Array.from(room.players.values());
    const sorted = [...playersList].sort((a, b) => b.cash - a.cash);

    room.finalRankings = sorted.map((p, idx) => {
      const equityCurve = [INITIAL_CASH];
      let totalTrades = 0;
      let totalParadoxDelta = 0;
      for (const day of room.pastDays) {
        const s = day.playerSummaries.find((item) => item.playerId === p.id);
        if (s) {
          equityCurve.push(s.endCash);
          totalTrades += s.tradeCount;
          totalParadoxDelta += s.paradoxDelta;
        }
      }
      const totalPnl = round2(p.cash - INITIAL_CASH);
      return {
        rank: idx + 1,
        playerId: p.id,
        name: p.name,
        kind: p.kind,
        botArchetype: p.botArchetype,
        finalCash: round2(p.cash),
        totalPnl,
        returnPct: round2((totalPnl / INITIAL_CASH) * 100),
        bankrupt: p.bankrupt,
        totalTrades,
        totalParadoxDelta: round2(totalParadoxDelta),
        style: classifyPlayerArchetype(p.id, room.pastDays),
        equityCurve
      };
    });

    this.bumpRevision(room);
  }

  private prepareNodeReadyFlags(room: GameRoom): void {
    for (const p of room.players.values()) {
      p.ready = p.bankrupt;
    }
  }

  private checkAdvanceIfAllReady(room: GameRoom): void {
    const players = Array.from(room.players.values());
    if (room.phase === 'BRIEFING') {
      const allReady = players.every((p) => p.ready || p.bankrupt);
      if (allReady) {
        this.enterTrading(room);
      }
    } else if (room.phase === 'TRADING') {
      const activePlayers = players.filter((p) => !p.bankrupt);
      const allReady = activePlayers.every((p) => p.ready);
      if (allReady) {
        this.advanceNodeOrSettle(room);
      }
    } else if (room.phase === 'SETTLEMENT') {
      const allReady = players.every((p) => p.ready);
      if (allReady) {
        if (room.dayIndex < room.config.totalDays) {
          this.enterDayBriefing(room, room.dayIndex + 1);
        } else {
          this.enterGameOver(room);
        }
      }
    }
  }

  private scheduleBots(room: GameRoom): void {
    if (room.botTimer) {
      clearTimeout(room.botTimer);
      room.botTimer = null;
    }
    const bots = Array.from(room.players.values()).filter(
      (p) => p.kind === 'bot' && !p.bankrupt && !p.ready
    );
    if (bots.length === 0) return;

    const hasHumans = Array.from(room.players.values()).some((p) => p.kind === 'human');
    const delayMs = hasHumans && room.config.nodeDurationSec > 0 ? 220 : 5;

    const expectedDay = room.dayIndex;
    const expectedNode = room.currentNode;

    room.botTimer = setTimeout(() => {
      room.botTimer = null;
      if (room.phase !== 'TRADING' || room.dayIndex !== expectedDay || room.currentNode !== expectedNode) {
        return;
      }

      for (const bot of bots) {
        if (bot.bankrupt || bot.ready) continue;
        const view = this.buildPlayerStateView(room, bot);
        const orders = decideBotOrders(view, bot.botArchetype ?? 'arbitrageur', bot.botRng ?? Math.random);
        const validation = validateOrderBatch({
          orders,
          positions: bot.positions,
          dailyVolumeUsed: bot.dailyVolumeUsed,
          bankrupt: bot.bankrupt,
          leverage: bot.leverage,
          augment: bot.selectedAugment
        });
        if (validation.valid) {
          const nodeTime = TIME_NODES[room.currentNode].time;
          for (const item of validation.normalized) {
            room.currentDayOrders.push({
              id: `ord_${crypto.randomBytes(5).toString('hex')}`,
              playerId: bot.id,
              playerName: bot.name,
              stockId: item.stockId,
              node: room.currentNode,
              time: nodeTime,
              quantity: item.quantity
            });
            bot.positions[item.stockId] = (bot.positions[item.stockId] ?? 0) + item.quantity;
            bot.dailyVolumeUsed += Math.abs(item.quantity);
          }
        }
        bot.ready = true;
      }

      this.bumpRevision(room);
      this.checkAdvanceIfAllReady(room);
    }, delayMs);
  }

  private startRoomTicker(room: GameRoom): void {
    if (room.tickInterval) {
      clearInterval(room.tickInterval);
      room.tickInterval = null;
    }
    if (room.timeRemainingSec === null) return;

    room.tickInterval = setInterval(() => {
      if (room.timeRemainingSec === null) return;
      if (room.timeRemainingSec > 1) {
        room.timeRemainingSec -= 1;
        this.emitToWs(room, 'timer');
        return;
      }

      room.timeRemainingSec = 0;
      if (room.phase === 'BRIEFING') {
        this.enterTrading(room);
      } else if (room.phase === 'TRADING') {
        this.advanceNodeOrSettle(room);
      }
    }, 1000);
  }

  private clearTimers(room: GameRoom): void {
    if (room.tickInterval) {
      clearInterval(room.tickInterval);
      room.tickInterval = null;
    }
    if (room.botTimer) {
      clearTimeout(room.botTimer);
      room.botTimer = null;
    }
  }

  private bumpRevision(room: GameRoom): void {
    room.revision += 1;
    this.emitToWs(room, 'state');
    this.flushWaiters(room);
  }

  private emitToWs(room: GameRoom, eventType: 'state' | 'timer'): void {
    for (const sub of room.wsSubscribers) {
      sub(room, eventType);
    }
  }

  private isActionableForPlayer(room: GameRoom, player: InternalPlayer): boolean {
    if (room.phase === 'GAME_OVER') return true;
    if (room.phase === 'SETTLEMENT') return !player.ready;
    if (room.phase === 'BRIEFING' || room.phase === 'TRADING') {
      return !player.ready && !player.bankrupt;
    }
    return false;
  }

  private flushWaiters(room: GameRoom): void {
    for (const waiter of Array.from(room.waiters)) {
      if (room.revision <= waiter.sinceRevision) continue;
      const player = room.players.get(waiter.playerId);
      if (!player) continue;

      if (
        room.phase === 'GAME_OVER' ||
        room.phase === 'SETTLEMENT' ||
        this.isActionableForPlayer(room, player)
      ) {
        clearTimeout(waiter.timer);
        room.waiters.delete(waiter);
        waiter.resolve({
          changed: true,
          timedOut: false,
          state: this.buildPlayerStateView(room, player)
        });
      }
    }
  }

  private toPublicPlayer(p: InternalPlayer): PlayerPublicInfo {
    return {
      id: p.id,
      name: p.name,
      kind: p.kind,
      botArchetype: p.botArchetype,
      leverage: p.leverage,
      selectedAugment: p.selectedAugment,
      cash: round2(p.cash),
      bankrupt: p.bankrupt,
      ready: p.ready,
      isHost: p.isHost,
      connected: p.connected
    };
  }

  private toListItem(room: GameRoom): GameListItem {
    return {
      gameId: room.gameId,
      name: room.name,
      phase: room.phase,
      playerCount: room.players.size,
      maxPlayers: room.config.maxPlayers,
      dayIndex: room.dayIndex,
      totalDays: room.config.totalDays,
      config: room.config,
      players: Array.from(room.players.values()).map((p) => ({
        id: p.id,
        name: p.name,
        kind: p.kind,
        botArchetype: p.botArchetype
      }))
    };
  }

  private computeAvailableActions(room: GameRoom, player: InternalPlayer): string[] {
    if (room.phase === 'LOBBY') {
      return player.isHost && room.players.size >= 2
        ? ['start_game', 'add_bot', 'remove_player']
        : ['add_bot', 'wait'];
    }
    if (room.phase === 'BRIEFING') {
      return !player.ready && !player.bankrupt ? ['briefing_choice', 'ready'] : ['wait'];
    }
    if (room.phase === 'TRADING') {
      return !player.ready && !player.bankrupt ? ['submit_orders', 'ready'] : ['wait'];
    }
    if (room.phase === 'SETTLEMENT') {
      return !player.ready ? ['ready'] : ['wait'];
    }
    return ['game_over'];
  }

  public buildPlayerStateView(room: GameRoom, player: InternalPlayer): PlayerGameStateView {
    const market = room.dayIndex > 0 ? room.dayMarkets.get(room.dayIndex) : undefined;
    const nodeIdx = room.phase === 'TRADING' ? room.currentNode : room.phase === 'BRIEFING' ? MAX_TRADING_NODE : 0;
    const currentTimeLabel = TIME_NODES[nodeIdx]?.time ?? '09:30';

    const grossPosition = STOCKS.reduce((sum, s) => sum + Math.abs(player.positions[s.id] ?? 0), 0);
    const yourOrdersToday = room.currentDayOrders.filter((o) => o.playerId === player.id);

    const stocks: StockStateView[] = STOCKS.map((spec) => {
      const gen = market?.stocks[spec.id];
      const prices = gen?.prices ?? TIME_NODES.map(() => spec.basePrice);
      const openPrice = prices[0];
      const currentOriginalPrice = prices[nodeIdx] ?? openPrice;
      const originalClosePrice = prices[MAX_TRADING_NODE] ?? openPrice;
      const originalIntradayChangePct = round2(((originalClosePrice - openPrice) / Math.max(openPrice, 1)) * 100);

      let anomaly = null;
      let openTelemetry: OpenModeNodeTelemetry[] | null = null;

      if (room.phase === 'TRADING' && room.config.infoMode !== 'hidden') {
        const stealthPlayerIds = new Set<string>();
        for (const other of room.players.values()) {
          if (other.id !== player.id && other.selectedAugment?.modifiers.darkPoolStealth) {
            stealthPlayerIds.add(other.id);
          }
        }
        anomaly = computeAnomalyTelemetry(
          spec,
          openPrice,
          room.currentDayOrders,
          room.currentNode,
          room.seed,
          room.dayIndex,
          {
            stealthPlayerIds,
            zeroJitter: Boolean(player.selectedAugment?.modifiers.zeroTelemetryJitter)
          }
        );
      }

      if (room.phase === 'TRADING' && room.config.infoMode === 'open') {
        // Reveal locked nodes (> currentNode) aggregate volumes without exposing individual player orders or current node
        openTelemetry = [];
        let cumQ = 0;
        for (let t = room.currentNode + 1; t <= MAX_TRADING_NODE; t++) {
          const nodeOrders = room.currentDayOrders.filter((o) => o.stockId === spec.id && o.node === t);
          const netVol = nodeOrders.reduce((acc, o) => acc + o.quantity, 0);
          const grossVol = nodeOrders.reduce((acc, o) => acc + Math.abs(o.quantity), 0);
          cumQ += netVol;
          openTelemetry.push({
            node: t,
            time: TIME_NODES[t].time,
            netVolume: netVol,
            grossVolume: grossVol,
            estimatedRewrittenPrice: round2(Math.max(1, prices[t] + spec.lambda * cumQ))
          });
        }
      }

      return {
        spec,
        openPrice,
        currentOriginalPrice,
        originalClosePrice,
        originalIntradayChangePct,
        pattern: gen?.pattern ?? 'flat',
        headlineZh: gen?.headlineZh ?? '等待时间跃迁初始化…',
        headlineEn: gen?.headlineEn ?? 'Awaiting temporal jump initialization...',
        originalCurve: TIME_NODES.map((tn, idx) => ({
          node: tn.node,
          time: tn.time,
          price: prices[idx] ?? openPrice
        })),
        yourPosition: player.positions[spec.id] ?? 0,
        yourOrders: yourOrdersToday.filter((o) => o.stockId === spec.id),
        anomaly,
        openTelemetry
      };
    });

    const activeForwardBots = market
      ? [
          ...(room.config.enableForwardBots === false ? [] : market.forwardBots),
          ...(room.config.enableRetailHerd !== false ? [RETAIL_HERD_META] : [])
        ]
      : [];

    const portfolioLimits = getEffectivePortfolioLimits(player.leverage, player.selectedAugment);
    const maxLeverage = player.selectedAugment?.modifiers.unlock4xLeverage ? 4 : 3;

    return {
      gameId: room.gameId,
      gameName: room.name,
      revision: room.revision,
      phase: room.phase,
      config: room.config,
      dayIndex: room.dayIndex,
      totalDays: room.config.totalDays,
      calendarLabel:
        room.dayIndex > 0
          ? getDayLabel(room.dayIndex, room.config.totalDays)
          : 'TEMPORAL LOBBY // STANDBY',
      currentNode: nodeIdx,
      currentTimeLabel,
      timeRemainingSec: room.timeRemainingSec,
      you: {
        id: player.id,
        name: player.name,
        kind: player.kind,
        leverage: player.leverage,
        maxLeverage,
        offeredAugments: player.offeredAugments,
        selectedAugment: player.selectedAugment,
        cash: round2(player.cash),
        bankrupt: player.bankrupt,
        ready: player.ready,
        isHost: player.isHost,
        positions: { ...player.positions },
        grossPosition,
        maxGrossPosition: portfolioLimits.maxGrossPosition,
        dailyVolumeUsed: player.dailyVolumeUsed,
        maxDailyVolume: portfolioLimits.maxDailyVolume,
        committedOrdersToday: yourOrdersToday
      },
      players: Array.from(room.players.values()).map((p) => this.toPublicPlayer(p)),
      stocks,
      activeForwardBots,
      marketEvent: market?.marketEvent ?? null,
      currentDayReport: room.currentDayReport,
      pastDays: room.pastDays,
      finalRankings: room.finalRankings,
      availableActions: this.computeAvailableActions(room, player)
    };
  }
}

export class RoomError extends Error {
  public readonly statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}
