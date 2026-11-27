import React, { useEffect, useState } from 'react';
import { BOT_ARCHETYPE_META } from '../../shared/constants.js';
import type {
  BotArchetype,
  GameListItem,
  InfoMode,
  PlayerGameStateView
} from '../../shared/types.js';
import { synth } from '../audio/synth.js';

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

const ARCHETYPES: BotArchetype[] = [
  'arbitrageur',
  'contrarian',
  'manipulator',
  'late_mover',
  'hedger'
];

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
  const [roomName, setRoomName] = useState('CHRONO-ARENA');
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
        roomName: roomName.trim() || 'CHRONO-ARENA',
        playerName: playerName.trim(),
        totalDays,
        nodeDurationSec,
        infoMode,
        autoBots: fillBotsOnCreate ? ['arbitrageur', 'contrarian', 'manipulator', 'late_mover'] : []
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
    <div style={{ maxWidth: 1180, width: '100%', margin: '0 auto', padding: '20px 18px 40px' }}>
      {/* Hero Glitch Banner */}
      <div
        className="panel"
        style={{
          marginBottom: 18,
          borderColor: 'var(--cyan)',
          background:
            'linear-gradient(120deg, rgba(0, 240, 255, 0.08), rgba(10, 15, 24, 0.96) 48%, rgba(255, 0, 110, 0.08))'
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
              <span className="badge badge-cyan">CHRONO-TERMINAL v0.1</span>
              <span className="badge badge-magenta">TIME-TRAVEL FINANCIAL THEORY</span>
            </div>
            <h1
              className="glitch-text"
              data-text="YESTERDAY'S CLOSE // 《昨日收盘》"
              style={{ margin: '4px 0 8px', fontSize: 28, letterSpacing: '0.06em' }}
            >
              YESTERDAY&apos;S CLOSE // 《昨日收盘》
            </h1>
            <div style={{ color: 'var(--amber)', fontSize: 13.5, fontWeight: 600 }}>
              「你知道明天的股价。他们也知道。所以，明天已经不是原来的明天了。」
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="btn" onClick={() => { synth.playClick(); onOpenRulesModal(); }}>
              [?] 规则说明 RULES
            </button>
            <button className="btn btn-magenta" onClick={() => { synth.playClick(); onOpenAgentModal(); }}>
              [AI] 接入大模型 / MCP / API
            </button>
          </div>
        </div>
      </div>

      {!state ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 16 }}>
          {/* Create Room */}
          <form className="panel" onSubmit={handleCreate}>
            <div className="panel-header">
              <span>CREATE TIMELINE ROOM // 创建时间线对局</span>
              <span className="badge badge-emerald">NEW JUMP</span>
            </div>

            <div style={{ display: 'grid', gap: 10 }}>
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

              <button className="btn btn-primary" type="submit" disabled={busy} style={{ marginTop: 6, padding: '10px 14px' }}>
                {busy ? 'INITIALIZING...' : '▶ CREATE & ENTER ROOM // 创建并进入'}
              </button>
            </div>
          </form>

          {/* Join / Browse Active Rooms */}
          <div className="panel">
            <div className="panel-header">
              <span>JOIN ACTIVE TIMELINE // 加入已有对局</span>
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
              <div className="text-muted" style={{ padding: '18px 8px', border: '1px dashed var(--border-dim)', borderRadius: 4, textAlign: 'center' }}>
                当前暂无活跃房间，左侧可一键创建对局。
              </div>
            ) : (
              <div style={{ display: 'grid', gap: 8, maxHeight: 260, overflowY: 'auto' }}>
                {rooms.map((room) => (
                  <div
                    key={room.gameId}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '8px 10px',
                      borderRadius: 4,
                      border: '1px solid var(--border-dim)',
                      background: 'rgba(5, 8, 15, 0.85)'
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 700 }}>
                        <span className="text-cyan">{room.gameId}</span> · {room.name}
                      </div>
                      <div className="text-secondary" style={{ fontSize: 11 }}>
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
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <span>LOBBY // {state.gameName}</span>
              <span className="badge badge-cyan">ROOM CODE: {state.gameId}</span>
              <span className="badge badge-amber">{state.totalDays} DAYS</span>
              <span className="badge">
                TIMER: {state.config.nodeDurationSec === 0 ? 'UNLIMITED (MANUAL)' : `${state.config.nodeDurationSec}s / NODE`}
              </span>
              <span className="badge badge-magenta">INFO: {state.config.infoMode.toUpperCase()}</span>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn btn-sm btn-magenta" onClick={() => { synth.playClick(); onOpenAgentModal(); }}>
                + INVITE AI AGENT / MCP
              </button>
              <button className="btn btn-sm" onClick={() => { synth.playClick(); onLeaveSession(); }}>
                LEAVE ROOM
              </button>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: 16 }}>
            {/* Players Roster */}
            <div>
              <div className="label">PARTICIPANTS ({state.players.length}/{state.config.maxPlayers})</div>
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
                        {p.kind === 'human' && <span className="badge badge-emerald">HUMAN GUI</span>}
                        {p.kind === 'ai_agent' && <span className="badge badge-magenta">AI AGENT</span>}
                        {p.kind === 'bot' && <span className="badge">BUILTIN BOT</span>}
                      </td>
                      <td className="text-secondary">
                        {p.botArchetype ? BOT_ARCHETYPE_META[p.botArchetype].labelZh : p.kind === 'ai_agent' ? 'External API / MCP' : 'Web Terminal'}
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
                <div className="label">DEPLOY BUILT-IN AI OPPONENTS // 添加内置 AI 对手</div>
                <div style={{ display: 'grid', gap: 6 }}>
                  {ARCHETYPES.map((arch) => {
                    const meta = BOT_ARCHETYPE_META[arch];
                    return (
                      <div
                        key={arch}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          padding: '6px 10px',
                          border: '1px solid var(--border-dim)',
                          borderRadius: 4,
                          background: 'rgba(5, 8, 15, 0.7)'
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 600, color: 'var(--cyan)' }}>{meta.labelZh}</div>
                          <div className="text-muted" style={{ fontSize: 11 }}>{meta.summary}</div>
                        </div>
                        <button
                          className="btn btn-sm"
                          disabled={state.players.length >= state.config.maxPlayers}
                          onClick={() => { synth.playClick(); void onAddBot(arch); }}
                        >
                          + ADD
                        </button>
                      </div>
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
                    ? '至少需要 2 名玩家才可开启时间跃迁。'
                    : state.you.isHost
                    ? '所有玩家就位。随时可开启 15:00 逆时交易！'
                    : '等待房主启动时间跃迁…'}
                </div>
                <button
                  className="btn btn-primary"
                  style={{ padding: '10px 18px', fontSize: 13 }}
                  disabled={!state.you.isHost || state.players.length < 2}
                  onClick={() => { synth.playNodeLock(); void onStartGame(); }}
                >
                  ▶ INITIATE JUMP // 开启对局
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
