export type GamePhase = 'LOBBY' | 'BRIEFING' | 'TRADING' | 'SETTLEMENT' | 'GAME_OVER';

export type InfoMode = 'partial' | 'hidden' | 'open';

export type PlayerKind = 'human' | 'ai_agent' | 'bot';

export type BotArchetype =
  | 'arbitrageur'
  | 'contrarian'
  | 'manipulator'
  | 'late_mover'
  | 'hedger';

export type LiquidityTier = 'HIGH' | 'MEDIUM' | 'MEDIUM_LOW' | 'LOW';
export type VolatilityTier = 'LOW' | 'MEDIUM' | 'HIGH';

export interface StockSpec {
  id: string;
  ticker: string;
  name: string;
  nameEn: string;
  archetype: string;
  archetypeEn: string;
  basePrice: number;
  volatility: number;
  lambda: number;
  maxPosition: number;
  maxOrderPerNode: number;
  liquidityTier: LiquidityTier;
  volatilityTier: VolatilityTier;
}

export interface TimeNodePoint {
  node: number;
  time: string;
  price: number;
}

export type OrderAction = 'buy' | 'sell' | 'short' | 'cover';

export interface OrderInput {
  stockId: string;
  quantity: number;
  action?: OrderAction;
}

export interface CommittedOrder {
  id: string;
  playerId: string;
  playerName: string;
  stockId: string;
  node: number;
  time: string;
  quantity: number;
}

export interface ExecutedOrder extends CommittedOrder {
  originalPrice: number;
  execPrice: number;
  openPrice: number;
  expectedPnl: number;
  actualPnl: number;
  pnlDelta: number;
}

export type DisturbanceLevel = 'NONE' | 'LOW' | 'MODERATE' | 'SEVERE' | 'CRITICAL';
export type ActivityLevel = 'QUIET' | 'LOW' | 'MODERATE' | 'HIGH' | 'EXTREME';
export type NetFlowSignal =
  | 'BALANCED'
  | 'SUSPECTED_INFLOW'
  | 'STRONG_INFLOW'
  | 'SUSPECTED_OUTFLOW'
  | 'STRONG_OUTFLOW';
export type LastNodeEcho = 'CALM' | 'RIPPLE' | 'SURGE';

export interface AnomalyTelemetry {
  disturbance: DisturbanceLevel;
  activity: ActivityLevel;
  netFlow: NetFlowSignal;
  lastNodeEcho: LastNodeEcho;
  disturbanceScore: number; // 0..1
}

export interface StockTimelineFrame {
  node: number;
  time: string;
  originalPrice: number;
  rewrittenPrice: number;
  execPrice: number;
  netVolume: number;
  grossVolume: number;
  cumulativeNetVolume: number;
  orders: ExecutedOrder[];
}

export interface StockDayReport {
  stockId: string;
  ticker: string;
  name: string;
  openPrice: number;
  originalClose: number;
  rewrittenClose: number;
  frames: StockTimelineFrame[];
}

export interface PlayerDaySummary {
  playerId: string;
  name: string;
  kind: PlayerKind;
  startCash: number;
  dayPnl: number;
  expectedPnl: number;
  paradoxDelta: number;
  endCash: number;
  bankrupt: boolean;
  tradeCount: number;
  grossVolume: number;
  pnlByStock: Record<string, number>;
}

export interface DayAward {
  title: string;
  titleEn: string;
  playerId: string;
  playerName: string;
  detail: string;
}

export interface DayReport {
  dayIndex: number;
  calendarLabel: string;
  stocks: StockDayReport[];
  playerSummaries: PlayerDaySummary[];
  allOrders: ExecutedOrder[];
  awards: DayAward[];
}

export interface RoomConfig {
  totalDays: number;
  nodeDurationSec: number;
  briefingDurationSec: number;
  infoMode: InfoMode;
  seed?: number;
  maxPlayers: number;
}

export interface PlayerPublicInfo {
  id: string;
  name: string;
  kind: PlayerKind;
  botArchetype?: BotArchetype;
  cash: number;
  bankrupt: boolean;
  ready: boolean;
  isHost: boolean;
  connected: boolean;
}

export interface PlayerSelfView {
  id: string;
  name: string;
  kind: PlayerKind;
  cash: number;
  bankrupt: boolean;
  ready: boolean;
  isHost: boolean;
  positions: Record<string, number>;
  grossPosition: number;
  maxGrossPosition: number;
  dailyVolumeUsed: number;
  maxDailyVolume: number;
  committedOrdersToday: CommittedOrder[];
}

export interface OpenModeNodeTelemetry {
  node: number;
  time: string;
  netVolume: number;
  grossVolume: number;
  estimatedRewrittenPrice: number;
}

export interface StockStateView {
  spec: StockSpec;
  openPrice: number;
  currentOriginalPrice: number;
  originalClosePrice: number;
  originalIntradayChangePct: number;
  pattern: string;
  headlineZh: string;
  headlineEn: string;
  originalCurve: TimeNodePoint[];
  yourPosition: number;
  yourOrders: CommittedOrder[];
  anomaly: AnomalyTelemetry | null;
  openTelemetry: OpenModeNodeTelemetry[] | null;
}

export interface EmergentStyleClassification {
  archetypeZh: string;
  archetypeEn: string;
  description: string;
}

export interface FinalRankingEntry {
  rank: number;
  playerId: string;
  name: string;
  kind: PlayerKind;
  botArchetype?: BotArchetype;
  finalCash: number;
  totalPnl: number;
  returnPct: number;
  bankrupt: boolean;
  totalTrades: number;
  totalParadoxDelta: number;
  style: EmergentStyleClassification;
  equityCurve: number[]; // [INITIAL_CASH, day1End, day2End, ...]
}

export interface PlayerGameStateView {
  gameId: string;
  gameName: string;
  revision: number;
  phase: GamePhase;
  config: RoomConfig;
  dayIndex: number;
  totalDays: number;
  calendarLabel: string;
  currentNode: number;
  currentTimeLabel: string;
  timeRemainingSec: number | null;
  you: PlayerSelfView;
  players: PlayerPublicInfo[];
  stocks: StockStateView[];
  currentDayReport: DayReport | null;
  pastDays: DayReport[];
  finalRankings: FinalRankingEntry[] | null;
  availableActions: string[];
}

export interface GameListItem {
  gameId: string;
  name: string;
  phase: GamePhase;
  playerCount: number;
  maxPlayers: number;
  dayIndex: number;
  totalDays: number;
  config: RoomConfig;
  players: Array<{ id: string; name: string; kind: PlayerKind; botArchetype?: BotArchetype }>;
}

export interface GeneratedStockDay {
  stockId: string;
  prices: number[]; // length 13 (index 0..12)
  pattern: string;
  headlineZh: string;
  headlineEn: string;
}

export interface GeneratedDayMarket {
  dayIndex: number;
  stocks: Record<string, GeneratedStockDay>;
}
