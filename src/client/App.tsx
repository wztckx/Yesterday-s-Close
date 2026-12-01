import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { BotArchetype, InfoMode, OrderInput, PlayerGameStateView } from '../shared/types.js';
import { synth } from './audio/synth.js';
import { AgentConnectModal } from './components/AgentConnectModal.js';
import { ExchangeBackdrop } from './components/ExchangeBackdrop.js';
import { GameOverView } from './components/GameOverView.js';
import { LobbyView } from './components/LobbyView.js';
import { RulesModal } from './components/RulesModal.js';
import { SettlementView } from './components/SettlementView.js';
import { TradingView } from './components/TradingView.js';
import { ChronoTurnstileLock } from './components/ChronoTurnstileLock.js';

interface StoredSession {
  gameId: string;
  playerId: string;
  token: string;
}

const SESSION_KEY = 'yesterdays_close_session_v1';

function loadSession(): StoredSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredSession;
    if (parsed.gameId && parsed.playerId && parsed.token) return parsed;
  } catch {
    // ignore
  }
  return null;
}

function saveSession(session: StoredSession | null) {
  try {
    if (!session) sessionStorage.removeItem(SESSION_KEY);
    else sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // ignore
  }
}

export const App: React.FC = () => {
  const [session, setSession] = useState<StoredSession | null>(() => loadSession());
  const [gameState, setGameState] = useState<PlayerGameStateView | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [muted, setMuted] = useState<boolean>(false);
  const [showAgentModal, setShowAgentModal] = useState<boolean>(false);
  const [showRulesModal, setShowRulesModal] = useState<boolean>(false);

  const wsRef = useRef<WebSocket | null>(null);

  const reportError = useCallback((err: unknown) => {
    const msg = err instanceof Error ? err.message : String(err);
    setErrorMsg(msg);
    window.setTimeout(() => {
      setErrorMsg((prev) => (prev === msg ? null : prev));
    }, 5000);
  }, []);

  const authFetch = useCallback(
    async <T,>(url: string, options: RequestInit = {}, overrideToken?: string): Promise<T> => {
      const tok = overrideToken || session?.token;
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...(options.headers as Record<string, string> | undefined)
      };
      if (tok) headers['Authorization'] = `Bearer ${tok}`;
      const res = await fetch(url, { ...options, headers });
      const data = await res.json();
      if (!res.ok) {
        throw new Error((data as { error?: string }).error || `HTTP ${res.status}`);
      }
      return data as T;
    },
    [session?.token]
  );

  // Restore session on mount & maintain WebSocket connection
  useEffect(() => {
    if (!session) {
      setGameState(null);
      return;
    }

    let cancelled = false;
    let reconnectTimer: number | null = null;

    const bootstrap = async () => {
      try {
        const state = await authFetch<PlayerGameStateView>(
          `/api/games/${encodeURIComponent(session.gameId)}/state`,
          {},
          session.token
        );
        if (!cancelled) setGameState(state);
      } catch {
        if (!cancelled) {
          saveSession(null);
          setSession(null);
          setGameState(null);
        }
        return;
      }

      const connectWs = () => {
        if (cancelled) return;
        const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsUrl = `${proto}//${window.location.host}/ws?gameId=${encodeURIComponent(
          session.gameId
        )}&playerId=${encodeURIComponent(session.playerId)}&token=${encodeURIComponent(session.token)}`;
        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        ws.onmessage = (event) => {
          try {
            const payload = JSON.parse(event.data) as {
              type: string;
              state?: PlayerGameStateView;
              error?: string;
            };
            if ((payload.type === 'state' || payload.type === 'timer') && payload.state) {
              setGameState(payload.state);
            } else if (payload.type === 'error' && payload.error) {
              reportError(payload.error);
            }
          } catch {
            // ignore malformed
          }
        };

        ws.onclose = () => {
          if (!cancelled) {
            reconnectTimer = window.setTimeout(connectWs, 1200);
          }
        };
      };

      connectWs();
    };

    void bootstrap();

    return () => {
      cancelled = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [session, authFetch, reportError]);

  const handleCreateGame = async (params: {
    roomName: string;
    playerName: string;
    totalDays: number;
    nodeDurationSec: number;
    infoMode: InfoMode;
    autoBots: BotArchetype[];
  }) => {
    try {
      const res = await authFetch<{
        gameId: string;
        hostPlayerId: string;
        hostToken: string;
        state: PlayerGameStateView;
      }>('/api/games', {
        method: 'POST',
        body: JSON.stringify({
          name: params.roomName,
          hostName: params.playerName,
          hostKind: 'human',
          autoBots: params.autoBots,
          config: {
            totalDays: params.totalDays,
            nodeDurationSec: params.nodeDurationSec,
            briefingDurationSec: params.nodeDurationSec === 0 ? 0 : 12,
            infoMode: params.infoMode
          }
        })
      });
      const nextSession: StoredSession = {
        gameId: res.gameId,
        playerId: res.hostPlayerId,
        token: res.hostToken
      };
      saveSession(nextSession);
      setSession(nextSession);
      setGameState(res.state);
    } catch (err) {
      reportError(err);
    }
  };

  const handleJoinGame = async (gameId: string, playerName: string) => {
    try {
      const res = await authFetch<{
        gameId: string;
        playerId: string;
        token: string;
        state: PlayerGameStateView;
      }>(`/api/games/${encodeURIComponent(gameId)}/join`, {
        method: 'POST',
        body: JSON.stringify({ name: playerName, kind: 'human' })
      });
      const nextSession: StoredSession = {
        gameId: res.gameId,
        playerId: res.playerId,
        token: res.token
      };
      saveSession(nextSession);
      setSession(nextSession);
      setGameState(res.state);
    } catch (err) {
      reportError(err);
    }
  };

  const handleAddBot = async (archetype: BotArchetype) => {
    if (!session) return;
    try {
      await authFetch(`/api/games/${encodeURIComponent(session.gameId)}/bots`, {
        method: 'POST',
        body: JSON.stringify({ archetype })
      });
    } catch (err) {
      reportError(err);
    }
  };

  const handleRemovePlayer = async (playerId: string) => {
    if (!session) return;
    try {
      await authFetch(
        `/api/games/${encodeURIComponent(session.gameId)}/players/${encodeURIComponent(playerId)}`,
        { method: 'DELETE' }
      );
    } catch (err) {
      reportError(err);
    }
  };

  const handleStartGame = async () => {
    if (!session) return;
    try {
      const res = await authFetch<{ state: PlayerGameStateView }>(
        `/api/games/${encodeURIComponent(session.gameId)}/start`,
        { method: 'POST', body: '{}' }
      );
      setGameState(res.state);
    } catch (err) {
      reportError(err);
    }
  };

  const handleSubmitOrders = async (orders: OrderInput[], ready: boolean) => {
    if (!session) return;
    try {
      const res = await authFetch<{ state: PlayerGameStateView }>(
        `/api/games/${encodeURIComponent(session.gameId)}/orders`,
        {
          method: 'POST',
          body: JSON.stringify({ orders, ready })
        }
      );
      setGameState(res.state);
    } catch (err) {
      reportError(err);
    }
  };

  const handleReady = async () => {
    if (!session) return;
    try {
      const res = await authFetch<{ state: PlayerGameStateView }>(
        `/api/games/${encodeURIComponent(session.gameId)}/ready`,
        { method: 'POST', body: '{}' }
      );
      setGameState(res.state);
    } catch (err) {
      reportError(err);
    }
  };

  const handleBriefingChoice = async (choice: { leverage?: number; augmentId?: string }) => {
    if (!session) return;
    try {
      const res = await authFetch<{ state: PlayerGameStateView }>(
        `/api/games/${encodeURIComponent(session.gameId)}/briefing-choice`,
        {
          method: 'POST',
          body: JSON.stringify(choice)
        }
      );
      setGameState(res.state);
    } catch (err) {
      reportError(err);
    }
  };

  const handleLeaveSession = () => {
    saveSession(null);
    setSession(null);
    setGameState(null);
  };

  const toggleMute = () => {
    setMuted((prev) => {
      const next = !prev;
      synth.muted = next;
      return next;
    });
  };

  const roomThemeClass =
    !gameState || gameState.phase === 'LOBBY'
      ? 'tenet-room-pincer'
      : gameState.phase === 'BRIEFING' || gameState.phase === 'TRADING'
      ? 'tenet-room-blue'
      : gameState.phase === 'SETTLEMENT'
      ? 'tenet-room-red'
      : 'tenet-room-brass';

  const backdropTone =
    !gameState || gameState.phase === 'LOBBY'
      ? 'pincer'
      : gameState.phase === 'BRIEFING' || gameState.phase === 'TRADING'
      ? 'blue'
      : gameState.phase === 'SETTLEMENT'
      ? 'red'
      : 'brass';

  return (
    <div className={`crt-shell ${roomThemeClass}`}>
      <ExchangeBackdrop tone={backdropTone} />
      {!gameState || gameState.phase === 'LOBBY' ? (
        <LobbyView
          state={gameState}
          onCreateGame={handleCreateGame}
          onJoinGame={handleJoinGame}
          onAddBot={handleAddBot}
          onRemovePlayer={handleRemovePlayer}
          onStartGame={handleStartGame}
          onLeaveSession={handleLeaveSession}
          onOpenAgentModal={() => setShowAgentModal(true)}
          onOpenRulesModal={() => setShowRulesModal(true)}
        />
      ) : gameState.phase === 'BRIEFING' || gameState.phase === 'TRADING' ? (
        <TradingView
          state={gameState}
          muted={muted}
          onToggleMute={toggleMute}
          onSubmitOrders={handleSubmitOrders}
          onBriefingChoice={handleBriefingChoice}
          onReady={handleReady}
          onLeaveSession={handleLeaveSession}
          onOpenAgentModal={() => setShowAgentModal(true)}
          onOpenRulesModal={() => setShowRulesModal(true)}
        />
      ) : gameState.phase === 'SETTLEMENT' ? (
        <SettlementView
          state={gameState}
          onReady={handleReady}
          onLeaveSession={handleLeaveSession}
          onOpenAgentModal={() => setShowAgentModal(true)}
          onOpenRulesModal={() => setShowRulesModal(true)}
        />
      ) : (
        <GameOverView state={gameState} onReturnToLobby={handleLeaveSession} />
      )}

      {showAgentModal && (
        <AgentConnectModal gameId={gameState?.gameId} onClose={() => setShowAgentModal(false)} />
      )}
      {showRulesModal && <RulesModal onClose={() => setShowRulesModal(false)} />}

      {errorMsg && (
        <div className="error-toast">
          <strong>[CHRONO-ERROR]</strong> {errorMsg}
        </div>
      )}

      <ChronoTurnstileLock phase={gameState?.phase} />
    </div>
  );
};
