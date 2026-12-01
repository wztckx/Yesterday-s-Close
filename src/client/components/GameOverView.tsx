import React, { useEffect, useRef, useState } from 'react';
import type { FinalRankingEntry, PlayerGameStateView } from '../../shared/types.js';
import { synth } from '../audio/synth.js';
import {
  ClockworkReaperEmblem,
  ContrarianOracleEmblem,
  DossierHeaderCrest,
  ShatteredHourglassEmblem
} from './ChronoEmblems.js';
import { ChronoHourglassSVG } from './ChronoHourglassSVG.js';
import { TiltCard3D } from './TiltCard3D.js';

interface GameOverViewProps {
  state: PlayerGameStateView;
  onReturnToLobby: () => void;
}

const PALETTE = ['#38bdf8', '#f43f5e', '#10b981', '#d4a259', '#a78bfa', '#fb7185', '#2dd4bf', '#f59e0b'];
const PAD = { top: 24, right: 24, bottom: 32, left: 76 };

export const GameOverView: React.FC<GameOverViewProps> = ({ state, onReturnToLobby }) => {
  const rankings: FinalRankingEntry[] = state.finalRankings ?? [];
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState<number>(800);
  const [hoverStep, setHoverStep] = useState<number | null>(null);

  const steps = Math.max(1, (rankings[0]?.equityCurve.length ?? 2) - 1);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const updateWidth = () => setContainerWidth(Math.max(320, Math.floor(container.clientWidth)));
    updateWidth();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateWidth);
      ro.observe(container);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || rankings.length === 0) return;

    const width = containerWidth;
    const height = 285;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const plotW = width - PAD.left - PAD.right;
    const plotH = height - PAD.top - PAD.bottom;

    const allVals = rankings.flatMap((r) => r.equityCurve);
    const minVal = Math.min(...allVals, 90000);
    const maxVal = Math.max(...allVals, 110000);
    const span = Math.max(1000, maxVal - minVal);
    const lo = minVal - span * 0.12;
    const hi = maxVal + span * 0.12;

    const xAt = (i: number) => PAD.left + (i / steps) * plotW;
    const yAt = (v: number) => PAD.top + ((hi - v) / Math.max(1, hi - lo)) * plotH;

    ctx.fillStyle = '#06090e';
    ctx.fillRect(0, 0, width, height);

    // Grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const y = PAD.top + (i / 4) * plotH;
      ctx.beginPath();
      ctx.moveTo(PAD.left, y);
      ctx.lineTo(width - PAD.right, y);
      ctx.stroke();

      const val = hi - (i / 4) * (hi - lo);
      ctx.fillStyle = '#64748b';
      ctx.font = '10.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'right';
      ctx.fillText(`¥${Math.round(val).toLocaleString()}`, PAD.left - 8, y + 3.5);
    }

    // Baseline ¥100,000 brass dashed line
    const yBase = yAt(100000);
    if (yBase >= PAD.top && yBase <= PAD.top + plotH) {
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = 'rgba(212, 162, 89, 0.45)';
      ctx.beginPath();
      ctx.moveTo(PAD.left, yBase);
      ctx.lineTo(width - PAD.right, yBase);
      ctx.stroke();
      ctx.restore();
    }

    // X labels
    for (let i = 0; i <= steps; i++) {
      const x = xAt(i);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.06)';
      ctx.beginPath();
      ctx.moveTo(x, PAD.top);
      ctx.lineTo(x, PAD.top + plotH);
      ctx.stroke();

      ctx.fillStyle = hoverStep === i ? '#e9bf78' : '#64748b';
      ctx.font = '10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(i === 0 ? 'START' : `DAY ${i}`, x, height - 10);
    }

    // Hover vertical rail
    if (hoverStep !== null) {
      const hx = xAt(hoverStep);
      ctx.save();
      ctx.strokeStyle = 'rgba(212, 162, 89, 0.5)';
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.moveTo(hx, PAD.top);
      ctx.lineTo(hx, PAD.top + plotH);
      ctx.stroke();
      ctx.restore();
    }

    // Curves
    rankings.forEach((r, idx) => {
      const color = PALETTE[idx % PALETTE.length];
      const isYou = r.playerId === state.you.id;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = isYou ? 3 : 1.9;
      if (isYou) {
        ctx.shadowColor = color;
        ctx.shadowBlur = 10;
      }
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
        ctx.arc(xAt(stepIdx), yAt(val), hoverStep === stepIdx ? 5 : isYou ? 4 : 3, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.restore();
    });
  }, [rankings, state.you.id, containerWidth, hoverStep, steps]);

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const plotW = rect.width - PAD.left - PAD.right;
    const ratio = (x - PAD.left) / Math.max(1, plotW);
    const step = Math.round(ratio * steps);
    if (step >= 0 && step <= steps) setHoverStep(step);
    else setHoverStep(null);
  };

  return (
    <div
      style={{
        position: 'relative',
        zIndex: 1,
        maxWidth: 1180,
        width: '100%',
        margin: '0 auto',
        padding: '20px 18px 48px'
      }}
    >
      {/* Top Twin Time-Flow Crest with Three.js 3D Brass Hourglass */}
      <DossierHeaderCrest
        kicker={`ROOM ${state.gameId} // ${state.totalDays} DAYS ARCHIVED`}
        title="FINAL TIMELINE DOSSIER"
        subtitleZh="最终时间线档案 · 全员清算报告"
        hourglassMode="brass"
      />

      {/* Freeport Final Dossier Control Bar */}
      <div
        className="panel-ornate"
        style={{
          marginBottom: 16,
          padding: '12px 18px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 14
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <ChronoHourglassSVG mode="brass" disturbance={0.1} size={60} interactive />
          <div>
            <span className="badge badge-amber">TEMPORAL PINCER COMPLETE // 闭环归档</span>
            <div className="text-secondary font-mono" style={{ fontSize: 12, marginTop: 4 }}>
              房间 {state.gameId} · {state.totalDays} 个逆向交易日已全部清算完毕
            </div>
          </div>
        </div>
        <button
          className="btn btn-amber btn-sheen"
          onClick={() => {
            synth.playClick();
            onReturnToLobby();
          }}
        >
          ↺ NEW TIMELINE // 返回大厅开新局
        </button>
      </div>

      {/* Top 3 Ornate 3D Metallic Podium Dossier Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 14, marginBottom: 16 }}>
        {rankings.slice(0, 3).map((r) => {
          const cardClass =
            r.rank === 1 ? 'card-luxury-gold' : r.rank === 2 ? 'card-luxury-ice' : 'card-luxury-crimson';
          const glintColor =
            r.rank === 1
              ? 'rgba(253, 230, 138, 0.28)'
              : r.rank === 2
              ? 'rgba(56, 189, 248, 0.25)'
              : 'rgba(244, 63, 94, 0.25)';

          return (
            <TiltCard3D
              key={r.playerId}
              className={`panel-ornate ${cardClass}`}
              accentColor={glintColor}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <span className={`badge ${r.rank === 1 ? 'badge-amber' : r.rank === 2 ? 'badge-cyan' : 'badge-magenta'}`}>
                  {r.rank === 1 ? '👑 CHAMPION // #1' : `RANK #${r.rank}`}
                </span>
                <span className="badge">{r.style.archetypeZh}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                {r.rank === 1 ? (
                  <ClockworkReaperEmblem size={64} />
                ) : r.rank === 2 ? (
                  <ContrarianOracleEmblem size={64} />
                ) : (
                  <ShatteredHourglassEmblem size={64} />
                )}
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: 19, fontWeight: 700 }}>
                    {r.name} {r.playerId === state.you.id && <span className="badge badge-cyan">YOU</span>}
                  </div>
                  <div
                    className="font-mono"
                    style={{
                      fontSize: 21,
                      fontWeight: 700,
                      color: r.rank === 1 ? 'var(--gold-bright)' : 'var(--emerald-bright)',
                      margin: '4px 0'
                    }}
                  >
                    ¥{r.finalCash.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </div>
                  <div className="text-secondary font-mono" style={{ fontSize: 11.5 }}>
                    {r.totalPnl >= 0 ? '+' : ''}¥{r.totalPnl.toFixed(0)} ({r.returnPct >= 0 ? '+' : ''}{r.returnPct.toFixed(2)}%)
                  </div>
                </div>
              </div>
              <div className="text-muted" style={{ fontSize: 11.5, marginTop: 8 }}>{r.style.description}</div>
            </TiltCard3D>
          );
        })}
      </div>

        {/* Interactive Equity Curve */}
        <div className="panel" style={{ marginBottom: 16 }}>
          <div className="panel-header">
            <span>EQUITY TRAJECTORY // 跨日净资产曲线</span>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              {rankings.map((r, idx) => (
                <span key={r.playerId} className="font-mono" style={{ color: PALETTE[idx % PALETTE.length], fontSize: 11 }}>
                  ● {r.name}
                </span>
              ))}
            </div>
          </div>
          <div ref={containerRef} style={{ position: 'relative' }}>
            <canvas
              ref={canvasRef}
              onMouseMove={handleMouseMove}
              onMouseLeave={() => setHoverStep(null)}
              style={{ display: 'block', borderRadius: 2, border: '1px solid var(--border-dim)', cursor: 'crosshair' }}
            />
            {hoverStep !== null && (
              <div
                style={{
                  position: 'absolute',
                  top: 12,
                  right: 16,
                  background: 'rgba(6, 9, 14, 0.92)',
                  backdropFilter: 'blur(8px)',
                  border: '1px solid rgba(212, 162, 89, 0.5)',
                  borderRadius: 2,
                  padding: '7px 10px',
                  fontFamily: 'var(--font-mono)',
                  fontSize: 11,
                  pointerEvents: 'none'
                }}
              >
                <div className="text-amber" style={{ fontWeight: 700, marginBottom: 4 }}>
                  {hoverStep === 0 ? 'START CAPITAL' : `END OF DAY ${hoverStep}`}
                </div>
                {rankings.map((r, idx) => (
                  <div key={r.playerId} style={{ display: 'flex', justifyContent: 'space-between', gap: 14 }}>
                    <span style={{ color: PALETTE[idx % PALETTE.length] }}>{r.name}</span>
                    <span className="text-primary">
                      ¥{(r.equityCurve[hoverStep] ?? r.finalCash).toLocaleString('en-US', { maximumFractionDigits: 0 })}
                    </span>
                  </div>
                ))}
              </div>
            )}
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
                  <td className="text-amber" style={{ fontWeight: 700 }}>#{r.rank}</td>
                  <td style={{ fontWeight: 700 }}>
                    {r.name} {r.playerId === state.you.id && <span className="badge badge-cyan">YOU</span>}
                    {r.bankrupt && <span className="badge badge-magenta">破产</span>}
                  </td>
                  <td className="text-secondary">{r.kind.toUpperCase()}</td>
                  <td>
                    <span className="badge badge-cyan">{r.style.archetypeZh}</span>
                  </td>
                  <td>{r.totalTrades}</td>
                  <td style={{ color: r.totalParadoxDelta >= 0 ? 'var(--emerald-bright)' : 'var(--magenta-bright)' }}>
                    {r.totalParadoxDelta >= 0 ? '+' : ''}¥{r.totalParadoxDelta.toFixed(0)}
                  </td>
                  <td style={{ color: r.totalPnl >= 0 ? 'var(--emerald-bright)' : 'var(--magenta-bright)', fontWeight: 700 }}>
                    {r.totalPnl >= 0 ? '+' : ''}¥{r.totalPnl.toFixed(2)} ({r.returnPct >= 0 ? '+' : ''}{r.returnPct.toFixed(1)}%)
                  </td>
                  <td className="text-cyan" style={{ fontWeight: 700 }}>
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
