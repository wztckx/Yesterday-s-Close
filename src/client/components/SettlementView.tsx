import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { PlayerGameStateView } from '../../shared/types.js';
import { synth } from '../audio/synth.js';
import { ChartCanvas } from './ChartCanvas.js';
import {
  ClockworkReaperEmblem,
  ContrarianOracleEmblem,
  DossierHeaderCrest,
  ShatteredHourglassEmblem
} from './ChronoEmblems.js';
import { ChronoHourglassSVG } from './ChronoHourglassSVG.js';
import { TiltCard3D } from './TiltCard3D.js';

interface SettlementViewProps {
  state: PlayerGameStateView;
  onReady: () => Promise<void>;
  onLeaveSession: () => void;
  onOpenAgentModal: () => void;
  onOpenRulesModal: () => void;
}

export const SettlementView: React.FC<SettlementViewProps> = ({
  state,
  onReady,
  onLeaveSession,
  onOpenAgentModal,
  onOpenRulesModal
}) => {
  const report = state.currentDayReport;
  const [selectedStockId, setSelectedStockId] = useState<string>(report?.stocks[0]?.stockId || 'TITN');
  const [replayProgress, setReplayProgress] = useState<number>(0);
  const [playing, setPlaying] = useState<boolean>(true);
  const [speed2x, setSpeed2x] = useState<boolean>(false);
  const [playerFilter, setPlayerFilter] = useState<string>('ALL');
  const [stockFilter, setStockFilter] = useState<string>('ALL');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [confirmExit, setConfirmExit] = useState<boolean>(false);

  const handleExitClick = () => {
    synth.playClick();
    if (!confirmExit) {
      setConfirmExit(true);
      window.setTimeout(() => setConfirmExit(false), 3200);
      return;
    }
    onLeaveSession();
  };

  const lastCrossedNodeRef = useRef<number>(0);
  const replayNode = Math.min(12, Math.floor(replayProgress));
  const selectedStockReport = useMemo(() => {
    return report?.stocks.find((s) => s.stockId === selectedStockId) ?? report?.stocks[0];
  }, [report, selectedStockId]);
  const activeFrameIdx = selectedStockReport
    ? Math.min(
        selectedStockReport.frames.length - 1,
        Math.floor((replayProgress / 12) * Math.max(1, selectedStockReport.frames.length - 1))
      )
    : 0;
  const activeFrame = selectedStockReport?.frames[activeFrameIdx];

  // Reset replay when entering a new day settlement
  useEffect(() => {
    setReplayProgress(0);
    lastCrossedNodeRef.current = 0;
    setPlaying(true);
  }, [report?.dayIndex]);

  // Smooth 60fps interpolated forward causality replay (0 -> 12)
  useEffect(() => {
    if (!playing || !report) return;

    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      const nodesPerSec = speed2x ? 4.2 : 2.1;

      setReplayProgress((prev) => {
        const next = Math.min(12, prev + dt * nodesPerSec);
        const crossed = Math.floor(next);

        if (crossed > lastCrossedNodeRef.current) {
          lastCrossedNodeRef.current = crossed;
          const stockRep = report.stocks.find((s) => s.stockId === selectedStockId);
          const frame = stockRep?.frames[crossed];
          if (frame && frame.grossVolume > 0) {
            synth.playGlitchTear();
          } else {
            synth.playTickForward();
          }
        }

        if (next >= 12) {
          setPlaying(false);
          const mySummary = report.playerSummaries.find((s) => s.playerId === state.you.id);
          if (mySummary) {
            if (mySummary.dayPnl >= 0) synth.playProfitChime();
            else synth.playParadoxLoss();
          }
        }
        return next;
      });

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [playing, speed2x, report, selectedStockId, state.you.id]);

  if (!report || !selectedStockReport) {
    return (
      <div style={{ padding: 24, textAlign: 'center' }} className="text-magenta font-mono">
        RECONSTRUCTING FORWARD TIMELINE...
      </div>
    );
  }

  const mySummary = report.playerSummaries.find((s) => s.playerId === state.you.id);
  const yourOrders = report.allOrders.filter((o) => o.playerId === state.you.id);

  const filteredAllOrders = report.allOrders.filter((o) => {
    if (playerFilter !== 'ALL' && o.playerId !== playerFilter) return false;
    if (stockFilter !== 'ALL' && o.stockId !== stockFilter) return false;
    return true;
  });

  const handleAdvance = async () => {
    if (submitting || state.you.ready) return;
    synth.playNodeLock();
    setSubmitting(true);
    try {
      await onReady();
    } finally {
      setSubmitting(false);
    }
  };

  const handleRestartReplay = () => {
    lastCrossedNodeRef.current = 0;
    setReplayProgress(0);
    setPlaying(true);
  };

  const handleSkipToEnd = () => {
    lastCrossedNodeRef.current = 12;
    setPlaying(false);
    setReplayProgress(12);
  };

  return (
    <div style={{ maxWidth: 1280, width: '100%', margin: '0 auto', padding: '16px 18px 44px' }}>
      {/* Top Twin Time-Flow Crest with Three.js 3D Forward Hourglass */}
      <DossierHeaderCrest
        kicker={`${report.calendarLabel} // RED ROOM SETTLEMENT`}
        title="TIMELINE SETTLEMENT DOSSIER"
        subtitleZh="正向因果重构与追溯清算"
        hourglassMode="forward"
      />

      {/* Red Room Action Bar */}
      <div
        className="panel-ornate"
        style={{
          marginBottom: 14,
          padding: '10px 18px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <ChronoHourglassSVG
            mode="forward"
            disturbance={playing ? 0.65 : 0.15}
            size={46}
            interactive
          />
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span className="badge badge-amber">{report.calendarLabel}</span>
            <span className="badge badge-magenta">FORWARD CAUSALITY ► {activeFrame?.time}</span>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn btn-sm" onClick={onOpenRulesModal}>[?] RULES</button>
          <button className="btn btn-sm" onClick={onOpenAgentModal}>[AI] {state.gameId}</button>
          <button
            className={`btn btn-sm ${confirmExit ? 'btn-magenta' : ''}`}
            onClick={handleExitClick}
            title="提前离开对局并返回大厅"
          >
            {confirmExit ? '确认撤离?' : '⎋ EXIT'}
          </button>
          <button
            className="btn btn-magenta btn-sheen"
            disabled={submitting || state.you.ready}
            onClick={() => void handleAdvance()}
          >
            {state.you.ready
              ? '✓ READY — 等待其他玩家...'
              : state.dayIndex < state.totalDays
              ? '◄ JUMP TO PREVIOUS DAY // 穿越至前一日'
              : '🏆 VIEW FINAL DOSSIER // 查看最终档案'}
          </button>
        </div>
      </div>

      {/* Phase 3: Forward Timeline Replay + Your Order Executions */}
      <div style={{ display: 'grid', gridTemplateColumns: '1.35fr 1fr', gap: 14, marginBottom: 14 }}>
        <div className="panel-ornate">
          <div className="panel-header">
            <span>CAUSALITY REPLAY // 正向因果重放 ({activeFrame?.time})</span>
            <div style={{ display: 'flex', gap: 6 }}>
              <button className="btn btn-sm" onClick={() => setPlaying((p) => !p)}>
                {playing ? '⏸ PAUSE' : '▶ PLAY'}
              </button>
              <button className="btn btn-sm" onClick={handleRestartReplay}>
                ↺ REPLAY
              </button>
              <button className="btn btn-sm" onClick={() => setSpeed2x((s) => !s)}>
                {speed2x ? '2x' : '1x'}
              </button>
              <button className="btn btn-sm btn-magenta" onClick={handleSkipToEnd}>
                ⏭ END
              </button>
            </div>
          </div>

          {/* Stock Tabs with Timeline Shift Indicator */}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
            {report.stocks.map((s) => {
              const delta = s.rewrittenClose - s.originalClose;
              const isSelected = s.stockId === selectedStockReport.stockId;
              return (
                <button
                  key={s.stockId}
                  className={`btn btn-sm ${isSelected ? 'btn-magenta' : ''}`}
                  onClick={() => setSelectedStockId(s.stockId)}
                >
                  <span>{s.ticker}</span>
                  <span
                    style={{
                      color: isSelected
                        ? '#ffffff'
                        : delta >= 0
                        ? 'var(--emerald-bright)'
                        : 'var(--magenta-bright)'
                    }}
                  >
                    {delta >= 0 ? '+' : ''}{delta.toFixed(1)}
                  </span>
                </button>
              );
            })}
          </div>

          <ChartCanvas
            mode="replay"
            report={selectedStockReport}
            replayNode={replayNode}
            replayProgress={replayProgress}
            yourPlayerId={state.you.id}
            height={305}
          />

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, marginTop: 10 }}>
            <div className="tenet-stat-cell" style={{ borderTopColor: 'rgba(212, 162, 89, 0.55)' }}>
              <div className="label">09:30 开盘锚点</div>
              <div className="font-mono text-amber" style={{ fontWeight: 700 }}>
                ¥{selectedStockReport.openPrice.toFixed(2)}
              </div>
            </div>
            <div className="tenet-stat-cell" style={{ borderTopColor: 'rgba(56, 189, 248, 0.55)' }}>
              <div className="label">原始收盘价</div>
              <div className="font-mono text-cyan" style={{ fontWeight: 700 }}>
                ¥{selectedStockReport.originalClose.toFixed(2)}
              </div>
            </div>
            <div className="tenet-stat-cell" style={{ borderTopColor: 'rgba(244, 63, 94, 0.55)' }}>
              <div className="label">改写中现价</div>
              <div className="font-mono text-magenta" style={{ fontWeight: 700 }}>
                ¥{activeFrame?.rewrittenPrice.toFixed(2)}
              </div>
            </div>
            <div className="tenet-stat-cell">
              <div className="label">最终时间线偏离</div>
              <div
                className="font-mono"
                style={{
                  fontWeight: 700,
                  color:
                    selectedStockReport.rewrittenClose - selectedStockReport.originalClose >= 0
                      ? 'var(--emerald-bright)'
                      : 'var(--magenta-bright)'
                }}
              >
                {selectedStockReport.rewrittenClose - selectedStockReport.originalClose >= 0 ? '+' : ''}
                ¥{(selectedStockReport.rewrittenClose - selectedStockReport.originalClose).toFixed(2)}
              </div>
            </div>
          </div>
        </div>

        {/* Live Showdown Feed: Your Orders with Paradox Reversal Flash */}
        <div className="panel" style={{ display: 'flex', flexDirection: 'column' }}>
          <div className="panel-header">
            <span>RETROACTIVE EXECUTION // 你的订单追溯结算</span>
            {mySummary && (
              <span className={`badge ${mySummary.dayPnl >= 0 ? 'badge-emerald' : 'badge-magenta'}`}>
                今日实际: {mySummary.dayPnl >= 0 ? '+' : ''}¥{mySummary.dayPnl.toFixed(2)}
              </span>
            )}
          </div>

          {mySummary && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 10 }}>
              <div className="tenet-stat-cell">
                <div className="label">原时间线预期</div>
                <div className="font-mono" style={{ fontWeight: 700 }}>
                  {mySummary.expectedPnl >= 0 ? '+' : ''}¥{mySummary.expectedPnl.toFixed(0)}
                </div>
              </div>
              <div className="tenet-stat-cell" style={{ borderTopColor: 'rgba(244, 63, 94, 0.5)' }}>
                <div className="label">因果偏离 PARADOX</div>
                <div
                  className="font-mono"
                  style={{
                    fontWeight: 700,
                    color: mySummary.paradoxDelta >= 0 ? 'var(--emerald-bright)' : 'var(--magenta-bright)'
                  }}
                >
                  {mySummary.paradoxDelta >= 0 ? '+' : ''}¥{mySummary.paradoxDelta.toFixed(0)}
                </div>
              </div>
              <div className="tenet-stat-cell" style={{ borderTopColor: 'rgba(56, 189, 248, 0.5)' }}>
                <div className="label">结算后现金</div>
                <div className="font-mono text-cyan" style={{ fontWeight: 700 }}>
                  ¥{mySummary.endCash.toLocaleString('en-US', { maximumFractionDigits: 2 })}
                </div>
              </div>
            </div>
          )}

          {yourOrders.length === 0 ? (
            <div className="text-muted">今日你在本时间线未提交任何订单。</div>
          ) : (
            <div style={{ overflowY: 'auto', maxHeight: 286 }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>时刻</th>
                    <th>标的 / 股数</th>
                    <th>原价 → 实际成交</th>
                    <th>预期 → 实际盈亏</th>
                  </tr>
                </thead>
                <tbody>
                  {yourOrders.map((o) => {
                    const revealed = replayNode >= o.node;
                    const isSignFlip =
                      (o.expectedPnl > 1 && o.actualPnl < -1) ||
                      (o.expectedPnl < -1 && o.actualPnl > 1);
                    const isParadox = revealed && (isSignFlip || Math.abs(o.actualPnl - o.expectedPnl) >= 400);

                    return (
                      <tr
                        key={o.id}
                        className={isParadox ? 'paradox-flash' : ''}
                        style={{ opacity: revealed ? 1 : 0.3, transition: 'opacity 0.25s ease' }}
                      >
                        <td className="text-cyan">{o.time}</td>
                        <td>
                          <strong>{o.stockId}</strong>{' '}
                          <span style={{ color: o.quantity > 0 ? 'var(--emerald-bright)' : 'var(--magenta-bright)' }}>
                            {o.quantity > 0 ? `+${o.quantity}` : o.quantity}
                          </span>
                        </td>
                        <td>
                          {revealed ? (
                            <span>
                              ¥{o.originalPrice.toFixed(1)} →{' '}
                              <strong className="text-amber">¥{o.execPrice.toFixed(2)}</strong>
                            </span>
                          ) : (
                            <span className="text-muted">重构中...</span>
                          )}
                        </td>
                        <td>
                          {revealed ? (
                            <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                              <span>
                                <span className="text-muted">{o.expectedPnl.toFixed(0)}</span> →{' '}
                                <strong style={{ color: o.actualPnl >= 0 ? 'var(--emerald-bright)' : 'var(--magenta-bright)' }}>
                                  {o.actualPnl >= 0 ? '+' : ''}{o.actualPnl.toFixed(0)}
                                </strong>
                              </span>
                              {isSignFlip && (
                                <span className="badge badge-magenta" style={{ padding: '1px 4px', fontSize: 9 }}>
                                  PARADOX
                                </span>
                              )}
                            </div>
                          ) : (
                            '—'
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Daily Awards as Ornate Luxury 3D Metallic Medal Cards */}
      {report.awards.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(270px, 1fr))', gap: 12, marginBottom: 14 }}>
          {report.awards.map((aw, idx) => {
            const cardClass =
              idx === 0 ? 'card-luxury-gold' : idx === 1 ? 'card-luxury-crimson' : 'card-luxury-ice';
            const glint =
              idx === 0
                ? 'rgba(253, 230, 138, 0.25)'
                : idx === 1
                ? 'rgba(244, 63, 94, 0.25)'
                : 'rgba(56, 189, 248, 0.25)';
            const badgeClass =
              idx === 0 ? 'badge-amber' : idx === 1 ? 'badge-magenta' : 'badge-cyan';

            return (
              <TiltCard3D
                key={`${aw.title}-${aw.playerId}`}
                className={`panel-ornate ${cardClass}`}
                accentColor={glint}
                style={{ padding: '13px 16px' }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                  {idx === 0 ? (
                    <ClockworkReaperEmblem size={58} />
                  ) : idx === 1 ? (
                    <ShatteredHourglassEmblem size={58} />
                  ) : (
                    <ContrarianOracleEmblem size={58} />
                  )}
                  <div style={{ minWidth: 0 }}>
                    <span className={`badge ${badgeClass}`} style={{ marginBottom: 5 }}>
                      {aw.title} // {aw.titleEn}
                    </span>
                    <div
                      style={{
                        fontFamily: 'var(--font-display)',
                        fontWeight: 700,
                        fontSize: 17,
                        color: 'var(--text-primary)'
                      }}
                    >
                      {aw.playerName}
                    </div>
                    <div className="text-secondary" style={{ fontSize: 11.5, marginTop: 2 }}>
                      {aw.detail}
                    </div>
                  </div>
                </div>
              </TiltCard3D>
            );
          })}
        </div>
      )}

      {/* Phase 4: Standings & Full Revealed Trades */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.25fr', gap: 14 }}>
        <div className="panel-ornate">
          <div className="panel-header">
            <span>DAILY STANDINGS // 当日资产清算榜</span>
          </div>
          <table className="data-table">
            <thead>
              <tr>
                <th>玩家</th>
                <th>预期盈亏</th>
                <th>因果差值</th>
                <th>实际日盈亏</th>
                <th>期末现金</th>
              </tr>
            </thead>
            <tbody>
              {[...report.playerSummaries]
                .sort((a, b) => b.endCash - a.endCash)
                .map((s) => (
                  <tr key={s.playerId}>
                    <td style={{ fontWeight: 700 }}>
                      {s.name}{' '}
                      <span className="badge badge-amber">{s.leverage ?? 1}x</span>{' '}
                      {s.augmentNameZh && <span className="badge badge-cyan">✦ {s.augmentNameZh}</span>}{' '}
                      {s.playerId === state.you.id && <span className="badge badge-cyan">YOU</span>}
                      {s.bankrupt && <span className="badge badge-magenta">破产</span>}
                      {s.augmentBonusPnl !== 0 && (
                        <div className="font-mono text-amber" style={{ fontSize: 10, marginTop: 2 }}>
                          海克斯修正: {s.augmentBonusPnl >= 0 ? '+' : ''}¥{s.augmentBonusPnl.toFixed(0)}
                        </div>
                      )}
                    </td>
                    <td className="text-secondary">
                      {s.expectedPnl >= 0 ? '+' : ''}¥{s.expectedPnl.toFixed(0)}
                    </td>
                    <td style={{ color: s.paradoxDelta >= 0 ? 'var(--emerald-bright)' : 'var(--magenta-bright)' }}>
                      {s.paradoxDelta >= 0 ? '+' : ''}¥{s.paradoxDelta.toFixed(0)}
                    </td>
                    <td style={{ fontWeight: 700, color: s.dayPnl >= 0 ? 'var(--emerald-bright)' : 'var(--magenta-bright)' }}>
                      {s.dayPnl >= 0 ? '+' : ''}¥{s.dayPnl.toFixed(0)}
                    </td>
                    <td className="text-cyan" style={{ fontWeight: 700 }}>
                      ¥{s.endCash.toLocaleString('en-US', { maximumFractionDigits: 2 })}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>

          {report.forwardSummaries && report.forwardSummaries.length > 0 && (
            <div style={{ marginTop: 14, paddingTop: 10, borderTop: '1px solid rgba(212, 162, 89, 0.25)' }}>
              <div className="font-mono text-amber" style={{ fontSize: 11, fontWeight: 700, marginBottom: 6 }}>
                ⚡ FORWARD PINCER REPORT // 正向时间势力与背景股民战报
              </div>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>正向势力</th>
                    <th>杠杆</th>
                    <th>微步成交</th>
                    <th>总成交量</th>
                    <th>净流向</th>
                  </tr>
                </thead>
                <tbody>
                  {report.forwardSummaries.map((f) => (
                    <tr key={f.actorId}>
                      <td style={{ fontWeight: 700 }}>
                        {f.actorKind === 'retail_herd' ? '🌊 ' : '► '}
                        {f.name}
                      </td>
                      <td className="font-mono text-amber">{f.leverage}x</td>
                      <td className="font-mono">{f.tradeCount}</td>
                      <td className="font-mono">{f.grossVolume}</td>
                      <td
                        className="font-mono"
                        style={{
                          fontWeight: 700,
                          color: f.netVolume >= 0 ? 'var(--emerald-bright)' : 'var(--magenta-bright)'
                        }}
                      >
                        {f.netVolume >= 0 ? `+${f.netVolume}` : f.netVolume}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="panel-ornate">
          <div className="panel-header">
            <span>REVEALED TIMELINE LEDGER // 全员公开复盘 ({filteredAllOrders.length})</span>
            <div style={{ display: 'flex', gap: 6 }}>
              <select
                className="select"
                style={{ width: 'auto', padding: '3px 8px', fontSize: 11 }}
                value={playerFilter}
                onChange={(e) => setPlayerFilter(e.target.value)}
              >
                <option value="ALL">全部参与者</option>
                {report.playerSummaries.map((p) => (
                  <option key={p.playerId} value={p.playerId}>[逆向] {p.name}</option>
                ))}
                {(report.forwardSummaries ?? []).map((f) => (
                  <option key={f.actorId} value={f.actorId}>
                    {f.actorKind === 'retail_herd' ? '[背景股民] ' : '[正向BOT] '}
                    {f.name}
                  </option>
                ))}
              </select>
              <select
                className="select"
                style={{ width: 'auto', padding: '3px 8px', fontSize: 11 }}
                value={stockFilter}
                onChange={(e) => setStockFilter(e.target.value)}
              >
                <option value="ALL">全部标的</option>
                {report.stocks.map((s) => (
                  <option key={s.stockId} value={s.stockId}>{s.ticker}</option>
                ))}
              </select>
            </div>
          </div>
          <div style={{ maxHeight: 280, overflowY: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>时刻</th>
                  <th>玩家</th>
                  <th>标的</th>
                  <th>股数</th>
                  <th>成交价</th>
                  <th>实际盈亏</th>
                </tr>
              </thead>
              <tbody>
                {filteredAllOrders.map((o) => (
                  <tr key={o.id}>
                    <td className="text-cyan">{o.time}</td>
                    <td>{o.playerName}</td>
                    <td style={{ fontWeight: 700 }}>{o.stockId}</td>
                    <td style={{ color: o.quantity > 0 ? 'var(--emerald-bright)' : 'var(--magenta-bright)', fontWeight: 700 }}>
                      {o.quantity > 0 ? `+${o.quantity}` : o.quantity}
                    </td>
                    <td>¥{o.execPrice.toFixed(2)}</td>
                    <td style={{ color: o.actualPnl >= 0 ? 'var(--emerald-bright)' : 'var(--magenta-bright)', fontWeight: 700 }}>
                      {o.actualPnl >= 0 ? '+' : ''}¥{o.actualPnl.toFixed(0)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Bottom Full-Width Timeline Summary Bar */}
      <div className="timeline-summary-bar font-mono">
        <span className="text-amber" style={{ fontFamily: 'var(--font-display)', letterSpacing: '0.14em', fontWeight: 700 }}>
          TIMELINE SUMMARY // {selectedStockReport.ticker} 时间线总结
        </span>
        <div style={{ display: 'flex', gap: 22, flexWrap: 'wrap', fontSize: 12 }}>
          <span>
            <span className="text-muted">开盘锚点 ANCHOR </span>
            <strong className="text-amber">¥{selectedStockReport.openPrice.toFixed(2)}</strong>
          </span>
          <span>
            <span className="text-muted">原始收盘 ORIGINAL </span>
            <strong className="text-cyan">¥{selectedStockReport.originalClose.toFixed(2)}</strong>
          </span>
          <span>
            <span className="text-muted">改写收盘 REWRITTEN </span>
            <strong className="text-magenta">¥{selectedStockReport.rewrittenClose.toFixed(2)}</strong>
          </span>
          <span>
            <span className="text-muted">因果偏离 GAP </span>
            <strong
              style={{
                color:
                  selectedStockReport.rewrittenClose - selectedStockReport.originalClose >= 0
                    ? 'var(--emerald-bright)'
                    : 'var(--magenta-bright)'
              }}
            >
              {selectedStockReport.rewrittenClose - selectedStockReport.originalClose >= 0 ? '+' : ''}
              {(
                ((selectedStockReport.rewrittenClose - selectedStockReport.originalClose) /
                  Math.max(1, selectedStockReport.originalClose)) *
                100
              ).toFixed(1)}
              %
            </strong>
          </span>
        </div>
      </div>
    </div>
  );
};
