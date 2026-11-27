import React, { useEffect, useMemo, useState } from 'react';
import type { PlayerGameStateView } from '../../shared/types.js';
import { synth } from '../audio/synth.js';
import { ChartCanvas } from './ChartCanvas.js';

interface SettlementViewProps {
  state: PlayerGameStateView;
  onReady: () => Promise<void>;
  onOpenAgentModal: () => void;
  onOpenRulesModal: () => void;
}

export const SettlementView: React.FC<SettlementViewProps> = ({
  state,
  onReady,
  onOpenAgentModal,
  onOpenRulesModal
}) => {
  const report = state.currentDayReport;
  const [selectedStockId, setSelectedStockId] = useState<string>(report?.stocks[0]?.stockId || 'TITN');
  const [replayNode, setReplayNode] = useState<number>(0);
  const [playing, setPlaying] = useState<boolean>(true);
  const [speed2x, setSpeed2x] = useState<boolean>(false);
  const [playerFilter, setPlayerFilter] = useState<string>('ALL');
  const [stockFilter, setStockFilter] = useState<string>('ALL');
  const [submitting, setSubmitting] = useState<boolean>(false);

  // Reset replay when entering a new day settlement
  useEffect(() => {
    setReplayNode(0);
    setPlaying(true);
  }, [report?.dayIndex]);

  useEffect(() => {
    if (!playing || !report) return;
    if (replayNode >= 12) {
      setPlaying(false);
      const mySummary = report.playerSummaries.find((s) => s.playerId === state.you.id);
      if (mySummary) {
        if (mySummary.dayPnl >= 0) synth.playProfitChime();
        else synth.playParadoxLoss();
      }
      return;
    }

    const delay = speed2x ? 240 : 480;
    const id = window.setTimeout(() => {
      const next = replayNode + 1;
      setReplayNode(next);
      const stockRep = report.stocks.find((s) => s.stockId === selectedStockId);
      const frame = stockRep?.frames[next];
      if (frame && frame.grossVolume > 0) {
        synth.playGlitchTear();
      } else {
        synth.playTickReverse();
      }
    }, delay);

    return () => window.clearTimeout(id);
  }, [playing, replayNode, speed2x, report, selectedStockId, state.you.id]);

  const selectedStockReport = useMemo(() => {
    return report?.stocks.find((s) => s.stockId === selectedStockId) ?? report?.stocks[0];
  }, [report, selectedStockId]);

  if (!report || !selectedStockReport) {
    return (
      <div style={{ padding: 24, textAlign: 'center' }} className="text-cyan">
        正在重构时间线结算报告…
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

  return (
    <div style={{ maxWidth: 1260, width: '100%', margin: '0 auto', padding: '14px 16px 40px' }}>
      {/* Top Banner */}
      <div className="chrono-hud" style={{ borderRadius: 6, marginBottom: 14, border: '1px solid var(--magenta)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span className="badge badge-cyan">{report.calendarLabel}</span>
          <span className="badge badge-magenta">PHASE 3 &amp; 4 // 正向重构与追溯清算</span>
          <span className="glitch-text" data-text="TIMELINE RECONSTRUCTED" style={{ fontSize: 16, fontWeight: 800 }}>
            TIMELINE RECONSTRUCTED
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn btn-sm" onClick={onOpenRulesModal}>[?] RULES</button>
          <button className="btn btn-sm" onClick={onOpenAgentModal}>[AI] {state.gameId}</button>
          <button
            className="btn btn-primary"
            disabled={submitting || state.you.ready}
            onClick={() => void handleAdvance()}
          >
            {state.you.ready
              ? '✓ READY — 等待其他玩家...'
              : state.dayIndex < state.totalDays
              ? '⏭ JUMP TO PREVIOUS DAY // 穿越至前一日'
              : '🏆 VIEW FINAL STANDINGS // 查看最终结算'}
          </button>
        </div>
      </div>

      {/* Phase 3: Forward Timeline Replay + Your Order Executions */}
      <div style={{ display: 'grid', gridTemplateColumns: '1.35fr 1fr', gap: 14, marginBottom: 14 }}>
        <div className="panel">
          <div className="panel-header">
            <span>CAUSALITY REPLAY // 正向因果重放 ({selectedStockReport.frames[replayNode]?.time})</span>
            <div style={{ display: 'flex', gap: 6 }}>
              <button className="btn btn-sm" onClick={() => setPlaying((p) => !p)}>
                {playing ? '⏸ PAUSE' : '▶ PLAY'}
              </button>
              <button className="btn btn-sm" onClick={() => { setReplayNode(0); setPlaying(true); }}>
                ↺ REPLAY
              </button>
              <button className="btn btn-sm" onClick={() => setSpeed2x((s) => !s)}>
                {speed2x ? '2x' : '1x'}
              </button>
              <button className="btn btn-sm btn-magenta" onClick={() => { setPlaying(false); setReplayNode(12); }}>
                ⏭ END
              </button>
            </div>
          </div>

          {/* Stock Tabs */}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
            {report.stocks.map((s) => {
              const delta = s.rewrittenClose - s.originalClose;
              return (
                <button
                  key={s.stockId}
                  className={`btn btn-sm ${s.stockId === selectedStockReport.stockId ? 'btn-primary' : ''}`}
                  onClick={() => setSelectedStockId(s.stockId)}
                >
                  {s.ticker} {s.name} ({delta >= 0 ? '+' : ''}{delta.toFixed(1)})
                </button>
              );
            })}
          </div>

          <ChartCanvas
            mode="replay"
            report={selectedStockReport}
            replayNode={replayNode}
            yourPlayerId={state.you.id}
            height={300}
          />

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, marginTop: 10 }}>
            <div style={{ padding: 8, background: '#070b12', borderRadius: 4, border: '1px solid var(--border-dim)' }}>
              <div className="label">09:30 开盘锚点</div>
              <div className="text-amber" style={{ fontWeight: 700 }}>¥{selectedStockReport.openPrice.toFixed(2)}</div>
            </div>
            <div style={{ padding: 8, background: '#070b12', borderRadius: 4, border: '1px solid var(--border-dim)' }}>
              <div className="label">原始收盘价</div>
              <div className="text-cyan" style={{ fontWeight: 700 }}>¥{selectedStockReport.originalClose.toFixed(2)}</div>
            </div>
            <div style={{ padding: 8, background: '#070b12', borderRadius: 4, border: '1px solid var(--border-dim)' }}>
              <div className="label">改写后收盘价</div>
              <div className="text-magenta" style={{ fontWeight: 700 }}>
                ¥{selectedStockReport.frames[replayNode]?.rewrittenPrice.toFixed(2)}
              </div>
            </div>
            <div style={{ padding: 8, background: '#070b12', borderRadius: 4, border: '1px solid var(--border-dim)' }}>
              <div className="label">时间线偏离</div>
              <div style={{ fontWeight: 700 }}>
                {(selectedStockReport.rewrittenClose - selectedStockReport.originalClose >= 0 ? '+' : '')}
                ¥{(selectedStockReport.rewrittenClose - selectedStockReport.originalClose).toFixed(2)}
              </div>
            </div>
          </div>
        </div>

        {/* Live Showdown Feed: Your Orders */}
        <div className="panel" style={{ display: 'flex', flexDirection: 'column' }}>
          <div className="panel-header">
            <span>RETROACTIVE EXECUTION // 你的订单追溯结算</span>
            {mySummary && (
              <span className={`badge ${mySummary.dayPnl >= 0 ? 'badge-emerald' : 'badge-magenta'}`}>
                今日实际盈亏: {mySummary.dayPnl >= 0 ? '+' : ''}¥{mySummary.dayPnl.toFixed(2)}
              </span>
            )}
          </div>

          {mySummary && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, 1fr)',
                gap: 8,
                marginBottom: 10,
                padding: 8,
                background: '#070b12',
                borderRadius: 4,
                border: '1px solid var(--border-dim)'
              }}
            >
              <div>
                <div className="label">原时间线预期</div>
                <div style={{ fontWeight: 700 }}>
                  {mySummary.expectedPnl >= 0 ? '+' : ''}¥{mySummary.expectedPnl.toFixed(0)}
                </div>
              </div>
              <div>
                <div className="label">因果偏离 Paradox</div>
                <div style={{ fontWeight: 700, color: mySummary.paradoxDelta >= 0 ? 'var(--emerald)' : 'var(--magenta)' }}>
                  {mySummary.paradoxDelta >= 0 ? '+' : ''}¥{mySummary.paradoxDelta.toFixed(0)}
                </div>
              </div>
              <div>
                <div className="label">结算后现金</div>
                <div className="text-cyan" style={{ fontWeight: 800 }}>
                  ¥{mySummary.endCash.toLocaleString('en-US', { maximumFractionDigits: 2 })}
                </div>
              </div>
            </div>
          )}

          {yourOrders.length === 0 ? (
            <div className="text-muted">今日你在本时间线未提交任何订单。</div>
          ) : (
            <div style={{ overflowY: 'auto', maxHeight: 280 }}>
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
                    return (
                      <tr key={o.id} style={{ opacity: revealed ? 1 : 0.32 }}>
                        <td className="text-cyan">{o.time}</td>
                        <td>
                          <strong>{o.stockId}</strong>{' '}
                          <span style={{ color: o.quantity > 0 ? 'var(--emerald)' : 'var(--magenta)' }}>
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
                            <span>
                              <span className="text-muted">{o.expectedPnl.toFixed(0)}</span> →{' '}
                              <strong style={{ color: o.actualPnl >= 0 ? 'var(--emerald)' : 'var(--magenta)' }}>
                                {o.actualPnl >= 0 ? '+' : ''}{o.actualPnl.toFixed(0)}
                              </strong>
                            </span>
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

      {/* Daily Awards */}
      {report.awards.length > 0 && (
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
          {report.awards.map((aw) => (
            <div
              key={`${aw.title}-${aw.playerId}`}
              className="panel"
              style={{ flex: '1 1 240px', padding: '10px 14px', borderColor: 'var(--amber)' }}
            >
              <div className="badge badge-amber" style={{ marginBottom: 4 }}>
                {aw.title} // {aw.titleEn}
              </div>
              <div style={{ fontWeight: 800, fontSize: 15, color: 'var(--cyan)' }}>{aw.playerName}</div>
              <div className="text-secondary" style={{ fontSize: 12 }}>{aw.detail}</div>
            </div>
          ))}
        </div>
      )}

      {/* Phase 4: Standings & Full Revealed Trades */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.25fr', gap: 14 }}>
        <div className="panel">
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
                      {s.name} {s.playerId === state.you.id && <span className="badge badge-cyan">YOU</span>}
                      {s.bankrupt && <span className="badge badge-magenta">破产</span>}
                    </td>
                    <td className="text-secondary">
                      {s.expectedPnl >= 0 ? '+' : ''}¥{s.expectedPnl.toFixed(0)}
                    </td>
                    <td style={{ color: s.paradoxDelta >= 0 ? 'var(--emerald)' : 'var(--magenta)' }}>
                      {s.paradoxDelta >= 0 ? '+' : ''}¥{s.paradoxDelta.toFixed(0)}
                    </td>
                    <td style={{ fontWeight: 700, color: s.dayPnl >= 0 ? 'var(--emerald)' : 'var(--magenta)' }}>
                      {s.dayPnl >= 0 ? '+' : ''}¥{s.dayPnl.toFixed(0)}
                    </td>
                    <td className="text-cyan" style={{ fontWeight: 800 }}>
                      ¥{s.endCash.toLocaleString('en-US', { maximumFractionDigits: 2 })}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>

        <div className="panel">
          <div className="panel-header">
            <span>REVEALED TIMELINE LEDGER // 全员公开复盘 ({filteredAllOrders.length})</span>
            <div style={{ display: 'flex', gap: 6 }}>
              <select
                className="select"
                style={{ width: 'auto', padding: '3px 8px', fontSize: 11 }}
                value={playerFilter}
                onChange={(e) => setPlayerFilter(e.target.value)}
              >
                <option value="ALL">全部玩家</option>
                {report.playerSummaries.map((p) => (
                  <option key={p.playerId} value={p.playerId}>{p.name}</option>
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
                    <td style={{ color: o.quantity > 0 ? 'var(--emerald)' : 'var(--magenta)', fontWeight: 700 }}>
                      {o.quantity > 0 ? `+${o.quantity}` : o.quantity}
                    </td>
                    <td>¥{o.execPrice.toFixed(2)}</td>
                    <td style={{ color: o.actualPnl >= 0 ? 'var(--emerald)' : 'var(--magenta)', fontWeight: 700 }}>
                      {o.actualPnl >= 0 ? '+' : ''}¥{o.actualPnl.toFixed(0)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
