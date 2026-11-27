import React, { useEffect, useRef } from 'react';
import type { FinalRankingEntry, PlayerGameStateView } from '../../shared/types.js';
import { synth } from '../audio/synth.js';

interface GameOverViewProps {
  state: PlayerGameStateView;
  onReturnToLobby: () => void;
}

const PALETTE = ['#00f0ff', '#ff006e', '#00ff88', '#ffb000', '#b388ff', '#ff80ab', '#64ffda', '#ffd180'];

export const GameOverView: React.FC<GameOverViewProps> = ({ state, onReturnToLobby }) => {
  const rankings: FinalRankingEntry[] = state.finalRankings ?? [];
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container || rankings.length === 0) return;

    const width = Math.max(320, container.clientWidth);
    const height = 280;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    const pad = { top: 24, right: 24, bottom: 32, left: 72 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;

    const allVals = rankings.flatMap((r) => r.equityCurve);
    const minVal = Math.min(...allVals, 90000);
    const maxVal = Math.max(...allVals, 110000);
    const span = Math.max(1000, maxVal - minVal);
    const lo = minVal - span * 0.12;
    const hi = maxVal + span * 0.12;

    const steps = Math.max(1, (rankings[0]?.equityCurve.length ?? 2) - 1);
    const xAt = (i: number) => pad.left + (i / steps) * plotW;
    const yAt = (v: number) => pad.top + ((hi - v) / Math.max(1, hi - lo)) * plotH;

    ctx.fillStyle = '#05080f';
    ctx.fillRect(0, 0, width, height);

    // Grid
    ctx.strokeStyle = 'rgba(30, 48, 74, 0.55)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const y = pad.top + (i / 4) * plotH;
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(width - pad.right, y);
      ctx.stroke();

      const val = hi - (i / 4) * (hi - lo);
      ctx.fillStyle = '#6c85a6';
      ctx.font = '11px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(`¥${Math.round(val).toLocaleString()}`, pad.left - 8, y + 4);
    }

    // X labels
    for (let i = 0; i <= steps; i++) {
      const x = xAt(i);
      ctx.fillStyle = '#6c85a6';
      ctx.font = '10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(i === 0 ? 'START' : `DAY ${i}`, x, height - 10);
    }

    // Curves
    rankings.forEach((r, idx) => {
      const color = PALETTE[idx % PALETTE.length];
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = r.playerId === state.you.id ? 3 : 2;
      ctx.beginPath();
      r.equityCurve.forEach((val, stepIdx) => {
        const x = xAt(stepIdx);
        const y = yAt(val);
        if (stepIdx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();

      r.equityCurve.forEach((val, stepIdx) => {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(xAt(stepIdx), yAt(val), 3.5, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.restore();
    });
  }, [rankings, state.you.id]);

  return (
    <div style={{ maxWidth: 1160, width: '100%', margin: '0 auto', padding: '24px 18px 48px' }}>
      <div className="panel" style={{ borderColor: 'var(--cyan)', marginBottom: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <span className="badge badge-magenta">CHRONO-SERIES COMPLETE // 时间线闭环完成</span>
            <h1 className="glitch-text" data-text="FINAL TIMELINE RANKINGS" style={{ margin: '8px 0 4px', fontSize: 26 }}>
              FINAL TIMELINE RANKINGS
            </h1>
            <div className="text-secondary">
              房间 {state.gameId} · {state.totalDays} 个逆向交易日已全部清算完毕
            </div>
          </div>
          <button
            className="btn btn-primary"
            onClick={() => {
              synth.playClick();
              onReturnToLobby();
            }}
          >
            ↺ NEW TIMELINE // 返回大厅开新局
          </button>
        </div>
      </div>

      {/* Top 3 Podium */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12, marginBottom: 16 }}>
        {rankings.slice(0, 3).map((r) => (
          <div
            key={r.playerId}
            className="panel"
            style={{
              borderColor: r.rank === 1 ? 'var(--amber)' : r.rank === 2 ? 'var(--cyan)' : 'var(--magenta)'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <span className={`badge ${r.rank === 1 ? 'badge-amber' : r.rank === 2 ? 'badge-cyan' : 'badge-magenta'}`}>
                RANK #{r.rank}
              </span>
              <span className="badge">{r.style.archetypeZh}</span>
            </div>
            <div style={{ fontSize: 18, fontWeight: 800 }}>
              {r.name} {r.playerId === state.you.id && <span className="badge badge-cyan">YOU</span>}
            </div>
            <div style={{ fontSize: 22, fontWeight: 800, color: 'var(--emerald)', margin: '6px 0' }}>
              ¥{r.finalCash.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <div className="text-secondary" style={{ fontSize: 12 }}>
              总盈亏 {r.totalPnl >= 0 ? '+' : ''}¥{r.totalPnl.toFixed(0)} ({r.returnPct >= 0 ? '+' : ''}{r.returnPct.toFixed(2)}%)
            </div>
            <div className="text-muted" style={{ fontSize: 11, marginTop: 4 }}>{r.style.description}</div>
          </div>
        ))}
      </div>

      {/* Equity Curve */}
      <div className="panel" style={{ marginBottom: 16 }}>
        <div className="panel-header">
          <span>EQUITY TRAJECTORY // 跨日净资产曲线</span>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {rankings.map((r, idx) => (
              <span key={r.playerId} style={{ color: PALETTE[idx % PALETTE.length], fontSize: 11 }}>
                ● {r.name}
              </span>
            ))}
          </div>
        </div>
        <div ref={containerRef}>
          <canvas ref={canvasRef} style={{ display: 'block', borderRadius: 4, border: '1px solid var(--border-dim)' }} />
        </div>
      </div>

      {/* Full Leaderboard */}
      <div className="panel">
        <div className="panel-header">
          <span>FULL LEADERBOARD &amp; EMERGENT ARCHETYPES // 全员战绩与流派画像</span>
        </div>
        <table className="data-table">
          <thead>
            <tr>
              <th>排名</th>
              <th>玩家</th>
              <th>身份</th>
              <th>涌现流派</th>
              <th>总交易笔数</th>
              <th>因果偏离累计</th>
              <th>总盈亏</th>
              <th>最终资产</th>
            </tr>
          </thead>
          <tbody>
            {rankings.map((r) => (
              <tr key={r.playerId}>
                <td className="text-amber" style={{ fontWeight: 800 }}>#{r.rank}</td>
                <td style={{ fontWeight: 700 }}>
                  {r.name} {r.playerId === state.you.id && <span className="badge badge-cyan">YOU</span>}
                  {r.bankrupt && <span className="badge badge-magenta">破产</span>}
                </td>
                <td className="text-secondary">{r.kind.toUpperCase()}</td>
                <td>
                  <span className="badge badge-cyan">{r.style.archetypeZh}</span>
                </td>
                <td>{r.totalTrades}</td>
                <td style={{ color: r.totalParadoxDelta >= 0 ? 'var(--emerald)' : 'var(--magenta)' }}>
                  {r.totalParadoxDelta >= 0 ? '+' : ''}¥{r.totalParadoxDelta.toFixed(0)}
                </td>
                <td style={{ color: r.totalPnl >= 0 ? 'var(--emerald)' : 'var(--magenta)', fontWeight: 700 }}>
                  {r.totalPnl >= 0 ? '+' : ''}¥{r.totalPnl.toFixed(2)} ({r.returnPct >= 0 ? '+' : ''}{r.returnPct.toFixed(1)}%)
                </td>
                <td className="text-cyan" style={{ fontWeight: 800 }}>
                  ¥{r.finalCash.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
