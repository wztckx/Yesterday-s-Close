import React, { useEffect, useState } from 'react';
import { ALL_REVERSE_BOT_ARCHETYPES, BOT_ARCHETYPE_META } from '../../shared/constants.js';
import type {
  BotArchetype,
  GameListItem,
  InfoMode,
  PlayerGameStateView
} from '../../shared/types.js';
import { synth } from '../audio/synth.js';
import { ChronoHourglassSVG } from './ChronoHourglassSVG.js';
import { DossierHeaderCrest } from './ChronoEmblems.js';
import { LobbyClosingBellConsole } from './LobbyClosingBellConsole.js';
import { TiltCard3D } from './TiltCard3D.js';

interface LobbyViewProps {
  state: PlayerGameStateView | null;
  onCreateGame: (params: {
    roomName: string;
    playerName: string;
    totalDays: number;
    nodeDurationSec: number;
    infoMode: InfoMode;
    autoBots: BotArchetype[];
  }) => Promise<void>;
  onJoinGame: (gameId: string, playerName: string) => Promise<void>;
  onAddBot: (archetype: BotArchetype) => Promise<void>;
  onRemovePlayer: (playerId: string) => Promise<void>;
  onStartGame: () => Promise<void>;
  onLeaveSession: () => void;
  onOpenAgentModal: () => void;
  onOpenRulesModal: () => void;
}

const ARCHETYPES: BotArchetype[] = [...ALL_REVERSE_BOT_ARCHETYPES];

const ARCHETYPE_GLYPH: Record<BotArchetype, { glyph: string; color: string }> = {
  arbitrageur: { glyph: '◈', color: 'var(--cyan-bright)' },
  contrarian: { glyph: '⇄', color: 'var(--magenta-bright)' },
  manipulator: { glyph: '⚡', color: 'var(--amber-bright)' },
  late_mover: { glyph: '⧗', color: 'var(--emerald-bright)' },
  hedger: { glyph: '⛨', color: 'var(--text-secondary)' },
  momentum_chaser: { glyph: '↗', color: 'var(--emerald-bright)' },
  panic_harvester: { glyph: '▼', color: 'var(--magenta-bright)' },
  volatility_sniper: { glyph: '◎', color: 'var(--amber-bright)' },
  shadow_mimic: { glyph: '◐', color: 'var(--cyan-bright)' },
  dawn_ambusher: { glyph: '☀', color: 'var(--amber-bright)' },
  close_scalper: { glyph: '☾', color: 'var(--cyan-bright)' },
  chaos_gambler: { glyph: '⚄', color: 'var(--magenta-bright)' }
};

function pickRandomDistinctBots(count: number): BotArchetype[] {
  const pool = [...ALL_REVERSE_BOT_ARCHETYPES];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, count);
}

export const LobbyView: React.FC<LobbyViewProps> = ({
  state,
  onCreateGame,
  onJoinGame,
  onAddBot,
  onRemovePlayer,
  onStartGame,
  onLeaveSession,
  onOpenAgentModal,
  onOpenRulesModal
}) => {
  const [rooms, setRooms] = useState<GameListItem[]>([]);
  const [playerName, setPlayerName] = useState('Trader-01');
  const [roomName, setRoomName] = useState('FREEPORT-01');
  const [joinCode, setJoinCode] = useState('');
  const [totalDays, setTotalDays] = useState(5);
  const [nodeDurationSec, setNodeDurationSec] = useState(18);
  const [infoMode, setInfoMode] = useState<InfoMode>('partial');
  const [fillBotsOnCreate, setFillBotsOnCreate] = useState(true);
  const [busy, setBusy] = useState(false);

  const fetchRooms = async () => {
    try {
      const res = await fetch('/api/games');
      if (res.ok) {
        const data = (await res.json()) as { games: GameListItem[] };
        setRooms(data.games);
      }
    } catch {
      // ignore transient network error
    }
  };

  useEffect(() => {
    if (state) return;
    void fetchRooms();
    const id = window.setInterval(fetchRooms, 3000);
    return () => window.clearInterval(id);
  }, [state]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!playerName.trim()) return;
    synth.playClick();
    setBusy(true);
    try {
      await onCreateGame({
        roomName: roomName.trim() || 'FREEPORT-01',
        playerName: playerName.trim(),
        totalDays,
        nodeDurationSec,
        infoMode,
        autoBots: fillBotsOnCreate ? pickRandomDistinctBots(4) : []
      });
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async (targetGameId: string) => {
    if (!playerName.trim() || !targetGameId.trim()) return;
    synth.playClick();
    setBusy(true);
    try {
      await onJoinGame(targetGameId.trim().toUpperCase(), playerName.trim());
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      style={{
        position: 'relative',
        zIndex: 1,
        maxWidth: 1180,
        width: '100%',
        margin: '0 auto',
        padding: '18px 18px 44px'
      }}
    >
      {/* Top Twin Time-Flow Crest */}
      <DossierHeaderCrest
        kicker="PROLOGUE // TEMPORAL PINCER PROTOCOL"
        title="YESTERDAY'S CLOSE"
        subtitleZh="《昨日收盘》 · 逆时金融博弈终端"
      />

      {/* Oslo Freeport Ornate Hero Banner with Interactive 3D Gyroscope */}
      <div className="panel-ornate" style={{ marginBottom: 18 }}>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 18
          }}
        >
          <div style={{ flex: '1 1 460px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
              <span className="badge badge-cyan">◄ BLUE ROOM · INVERTED</span>
              <span className="badge badge-amber">ANCHOR 09:30</span>
              <span className="badge badge-magenta">RED ROOM · FORWARD ►</span>
            </div>
            <div
              style={{
                color: 'var(--gold-bright)',
                fontSize: 15,
                fontWeight: 500,
                borderLeft: '2px solid var(--gold-mid)',
                paddingLeft: 12,
                lineHeight: 1.6
              }}
            >
              「你知道明天的股价。他们也知道。所以，明天已经不是原来的明天了。」
            </div>
            <div className="text-secondary" style={{ fontSize: 12, marginTop: 6, paddingLeft: 14 }}>
              全员共享同一份历史曲线，从 15:00 逆行交易至 09:30，再由开盘锚点正向重放、彼此改写成交价。
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
              <button className="btn btn-amber" onClick={() => { synth.playClick(); onOpenRulesModal(); }}>
                [?] PROTOCOL // 规则说明
              </button>
              <button className="btn btn-magenta" onClick={() => { synth.playClick(); onOpenAgentModal(); }}>
                [AI] UPLINK // 接入大模型 · MCP · API
              </button>
            </div>
          </div>

          {/* Interactive 3D Pincer Gyroscope Core */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              padding: '2px 10px'
            }}
          >
            <ChronoHourglassSVG mode="pincer" disturbance={0.22} size={134} variant="ornate" interactive />
            <div
              className="font-mono text-muted"
              style={{ fontSize: 9.5, letterSpacing: '0.16em', marginTop: 4 }}
            >
              CHRONO HOURGLASS · PINCER
            </div>
          </div>
        </div>
      </div>

        {!state ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 16 }}>
            {/* Create Room */}
            <form className="panel" onSubmit={handleCreate}>
              <div className="panel-header">
                <span>CREATE TIMELINE // 创建时间线对局</span>
                <span className="badge badge-cyan">BLUE ROOM</span>
              </div>

              <div style={{ display: 'grid', gap: 11 }}>
                <div>
                  <label className="label">你的代号 CALLSIGN</label>
                  <input
                    className="input"
                    value={playerName}
                    onChange={(e) => setPlayerName(e.target.value)}
                    maxLength={24}
                    placeholder="Trader-01"
                    required
                  />
                </div>

                <div>
                  <label className="label">房间名称 ROOM NAME</label>
                  <input
                    className="input"
                    value={roomName}
                    onChange={(e) => setRoomName(e.target.value)}
                    maxLength={32}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
                  <div>
                    <label className="label">交易天数 DAYS</label>
                    <select className="select" value={totalDays} onChange={(e) => setTotalDays(Number(e.target.value))}>
                      <option value={1}>1 天 (速战)</option>
                      <option value={3}>3 天</option>
                      <option value={5}>5 天 (标准周)</option>
                    </select>
                  </div>
                  <div>
                    <label className="label">单节点秒数 TIMER</label>
                    <select
                      className="select"
                      value={nodeDurationSec}
                      onChange={(e) => setNodeDurationSec(Number(e.target.value))}
                    >
                      <option value={12}>12 秒 (快节奏)</option>
                      <option value={18}>18 秒 (标准)</option>
                      <option value={30}>30 秒 (深思)</option>
                      <option value={0}>不限时 (人机/AI慢思考)</option>
                    </select>
                  </div>
                  <div>
                    <label className="label">信息公开 INFO</label>
                    <select className="select" value={infoMode} onChange={(e) => setInfoMode(e.target.value as InfoMode)}>
                      <option value="partial">部分公开 (推荐)</option>
                      <option value="open">完全公开净量</option>
                      <option value="hidden">完全隐藏盲押</option>
                    </select>
                  </div>
                </div>

                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', marginTop: 4 }}>
                  <input
                    type="checkbox"
                    checked={fillBotsOnCreate}
                    onChange={(e) => setFillBotsOnCreate(e.target.checked)}
                  />
                  <span className="text-secondary">自动填充 4 名不同流派的内置 AI 对手 (即开即玩)</span>
                </label>

                <button
                  className="btn btn-primary btn-sheen"
                  type="submit"
                  disabled={busy}
                  style={{ marginTop: 6, padding: '11px 14px' }}
                >
                  {busy ? 'INITIALIZING TURNSTILE...' : '◄ CREATE & ENTER ROOM // 创建并进入'}
                </button>
              </div>
            </form>

            {/* Join / Browse Active Rooms */}
            <div className="panel">
              <div className="panel-header">
                <span>ACTIVE TIMELINES // 加入已有对局</span>
                <button className="btn btn-sm" onClick={() => { synth.playClick(); void fetchRooms(); }}>
                  REFRESH
                </button>
              </div>

              <div style={{ marginBottom: 14 }}>
                <label className="label">输入房间号 ROOM CODE</label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    className="input"
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    placeholder="YC-XXXX"
                  />
                  <button
                    className="btn btn-emerald"
                    type="button"
                    disabled={busy || !joinCode.trim()}
                    onClick={() => void handleJoin(joinCode)}
                  >
                    JOIN
                  </button>
                </div>
              </div>

              <div className="label">OPEN ROOMS ({rooms.length})</div>
              {rooms.length === 0 ? (
                <div
                  className="text-muted"
                  style={{
                    padding: '22px 10px',
                    border: '1px dashed var(--border-dim)',
                    borderRadius: 2,
                    textAlign: 'center'
                  }}
                >
                  当前暂无活跃房间，左侧可一键创建新时间线对局。
                </div>
              ) : (
                <div style={{ display: 'grid', gap: 8, maxHeight: 260, overflowY: 'auto' }}>
                  {rooms.map((room) => (
                    <div
                      key={room.gameId}
                      className="tenet-stat-cell"
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '8px 10px'
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 700 }}>
                          <span className="text-cyan">{room.gameId}</span> · {room.name}
                        </div>
                        <div className="text-secondary font-mono" style={{ fontSize: 11 }}>
                          {room.phase} · {room.playerCount}/{room.maxPlayers} 玩家 · {room.config.totalDays}天 ·{' '}
                          {room.config.infoMode.toUpperCase()}
                        </div>
                      </div>
                      <button
                        className="btn btn-sm btn-primary"
                        disabled={busy || room.phase !== 'LOBBY' || room.playerCount >= room.maxPlayers}
                        onClick={() => void handleJoin(room.gameId)}
                      >
                        {room.phase === 'LOBBY' ? 'JOIN' : room.phase}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          /* In-Room Lobby */
          <div className="panel">
            <div className="panel-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span>FREEPORT LOBBY // {state.gameName}</span>
                <span className="badge badge-cyan">CODE: {state.gameId}</span>
                <span className="badge badge-amber">{state.totalDays} DAYS</span>
                <span className="badge">
                  TIMER: {state.config.nodeDurationSec === 0 ? 'UNLIMITED' : `${state.config.nodeDurationSec}s`}
                </span>
                <span className="badge badge-magenta">INFO: {state.config.infoMode.toUpperCase()}</span>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn btn-sm btn-magenta" onClick={() => { synth.playClick(); onOpenAgentModal(); }}>
                  + INVITE AI AGENT / MCP
                </button>
                <button className="btn btn-sm" onClick={() => { synth.playClick(); onLeaveSession(); }}>
                  LEAVE
                </button>
              </div>
            </div>

            {/* 14:00 -> 15:00 Live Closing Bell Clock-Lock & Synced K-Line Terminal */}
            <LobbyClosingBellConsole
              canLaunch={state.you.isHost && state.players.length >= 2}
              isHost={state.you.isHost}
              playerCount={state.players.length}
              onLaunch={onStartGame}
            />

            <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: 16 }}>
              {/* Players Roster */}
              <div>
                <div className="label">OPERATIVES ({state.players.length}/{state.config.maxPlayers})</div>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>代号</th>
                      <th>类型</th>
                      <th>流派 / 备注</th>
                      <th>操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.players.map((p) => (
                      <tr key={p.id}>
                        <td style={{ fontWeight: 700 }}>
                          {p.name}{' '}
                          {p.id === state.you.id && <span className="badge badge-cyan">YOU</span>}{' '}
                          {p.isHost && <span className="badge badge-amber">HOST</span>}
                        </td>
                        <td>
                          {p.kind === 'human' && <span className="badge badge-emerald">HUMAN</span>}
                          {p.kind === 'ai_agent' && <span className="badge badge-magenta">AI AGENT</span>}
                          {p.kind === 'bot' && <span className="badge">BOT</span>}
                        </td>
                        <td className="text-secondary">
                          {p.botArchetype
                            ? `${ARCHETYPE_GLYPH[p.botArchetype].glyph} ${BOT_ARCHETYPE_META[p.botArchetype].labelZh}`
                            : p.kind === 'ai_agent'
                            ? 'External API / MCP'
                            : 'Web Terminal'}
                        </td>
                        <td>
                          {(state.you.isHost || p.kind === 'bot') && p.id !== state.you.id && (
                            <button
                              className="btn btn-sm btn-magenta"
                              onClick={() => { synth.playClick(); void onRemovePlayer(p.id); }}
                            >
                              REMOVE
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Add Bots & Start Controls */}
              <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 14 }}>
                <div>
                  <div className="label">DEPLOY BUILT-IN AI OPERATIVES // 添加内置 AI 对手</div>
                  <div style={{ display: 'grid', gap: 6 }}>
                    {ARCHETYPES.map((arch) => {
                      const meta = BOT_ARCHETYPE_META[arch];
                      const visual = ARCHETYPE_GLYPH[arch];
                      return (
                        <TiltCard3D
                          key={arch}
                          maxTilt={4}
                          accentColor="rgba(56, 189, 248, 0.16)"
                          style={{
                            padding: '7px 10px',
                            border: '1px solid var(--border-dim)',
                            borderRadius: 2,
                            background: 'rgba(6, 9, 14, 0.78)'
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                              <span
                                style={{
                                  fontSize: 16,
                                  color: visual.color,
                                  width: 22,
                                  textAlign: 'center',
                                  flexShrink: 0
                                }}
                              >
                                {visual.glyph}
                              </span>
                              <div>
                                <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{meta.labelZh}</div>
                                <div className="text-muted" style={{ fontSize: 11 }}>{meta.summary}</div>
                              </div>
                            </div>
                            <button
                              className="btn btn-sm"
                              disabled={state.players.length >= state.config.maxPlayers}
                              onClick={() => { synth.playClick(); void onAddBot(arch); }}
                            >
                              + ADD
                            </button>
                          </div>
                        </TiltCard3D>
                      );
                    })}
                  </div>
                </div>

                <div
                  style={{
                    borderTop: '1px solid var(--border-dim)',
                    paddingTop: 12,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10
                  }}
                >
                  <div className="text-secondary" style={{ fontSize: 11.5 }}>
                    {state.players.length < 2
                      ? '至少需要 2 名玩家才可启动 15:00 收盘落锁。'
                      : state.you.isHost
                      ? '所有玩家就位。请长按上方时钟加速至 15:00 收盘以合门开局。'
                      : '等待房主长按时钟加速至 15:00 收盘…'}
                  </div>
                  <span className="badge badge-cyan" style={{ whiteSpace: 'nowrap' }}>
                    ↻ HOLD CLOCK TO 15:00
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}
    </div>
  );
};
