import React, { useMemo, useState } from 'react';
import { TIME_NODES } from '../../shared/constants.js';
import { validateOrderBatch } from '../../shared/engine.js';
import type {
  AnomalyTelemetry,
  OrderInput,
  PlayerGameStateView,
  StockStateView
} from '../../shared/types.js';
import { synth } from '../audio/synth.js';
import { ChartCanvas } from './ChartCanvas.js';

interface TradingViewProps {
  state: PlayerGameStateView;
  muted: boolean;
  onToggleMute: () => void;
  onSubmitOrders: (orders: OrderInput[], ready: boolean) => Promise<void>;
  onReady: () => Promise<void>;
  onOpenAgentModal: () => void;
  onOpenRulesModal: () => void;
}

const DISTURBANCE_ZH: Record<AnomalyTelemetry['disturbance'], string> = {
  NONE: '平静 NONE',
  LOW: '微弱 LOW',
  MODERATE: '明显 MODERATE',
  SEVERE: '严重 SEVERE',
  CRITICAL: '剧烈 CRITICAL'
};

const FLOW_ZH: Record<AnomalyTelemetry['netFlow'], string> = {
  BALANCED: '多空均衡',
  SUSPECTED_INFLOW: '疑似净流入 ▲',
  STRONG_INFLOW: '强力净流入 ▲▲',
  SUSPECTED_OUTFLOW: '疑似净流出 ▼',
  STRONG_OUTFLOW: '强力净流出 ▼▼'
};

function badgeClassForDisturbance(d?: AnomalyTelemetry['disturbance']): string {
  if (d === 'CRITICAL' || d === 'SEVERE') return 'badge badge-magenta';
  if (d === 'MODERATE') return 'badge badge-amber';
  if (d === 'LOW') return 'badge badge-cyan';
  return 'badge';
}

export const TradingView: React.FC<TradingViewProps> = ({
  state,
  muted,
  onToggleMute,
  onSubmitOrders,
  onReady,
  onOpenAgentModal,
  onOpenRulesModal
}) => {
  const [selectedStockId, setSelectedStockId] = useState<string>(state.stocks[0]?.spec.id || 'TITN');
  // Draft orders keyed by `${dayIndex}-${currentNode}` so 1s timer ticks NEVER wipe user input!
  const [draftsByKey, setDraftsByKey] = useState<Record<string, Record<string, number>>>({});
  const [submitting, setSubmitting] = useState(false);

  const nodeKey = `${state.dayIndex}-${state.currentNode}`;
  const currentDrafts = draftsByKey[nodeKey] ?? {};

  const selectedStock: StockStateView = useMemo(() => {
    return state.stocks.find((s) => s.spec.id === selectedStockId) ?? state.stocks[0];
  }, [state.stocks, selectedStockId]);

  const draftOrdersArray: OrderInput[] = useMemo(() => {
    return Object.entries(currentDrafts)
      .filter(([, q]) => q !== 0)
      .map(([stockId, quantity]) => ({ stockId, quantity }));
  }, [currentDrafts]);

  const validation = useMemo(() => {
    return validateOrderBatch({
      orders: draftOrdersArray,
      positions: state.you.positions,
      dailyVolumeUsed: state.you.dailyVolumeUsed,
      bankrupt: state.you.bankrupt
    });
  }, [draftOrdersArray, state.you.positions, state.you.dailyVolumeUsed, state.you.bankrupt]);

  const setDraftQty = (stockId: string, rawQty: number) => {
    const spec = state.stocks.find((s) => s.spec.id === stockId)?.spec;
    const maxNode = spec?.maxOrderPerNode ?? 100;
    const clamped = Math.max(-maxNode, Math.min(maxNode, Math.trunc(rawQty)));
    setDraftsByKey((prev) => ({
      ...prev,
      [nodeKey]: {
        ...(prev[nodeKey] ?? {}),
        [stockId]: clamped
      }
    }));
  };

  const selectedDraftQty = currentDrafts[selectedStock.spec.id] ?? 0;
  const selectedPos = selectedStock.yourPosition;
  const maxPos = selectedStock.spec.maxPosition;
  const maxNode = selectedStock.spec.maxOrderPerNode;
  const minAllowedDelta = Math.max(-maxNode, -maxPos - selectedPos);
  const maxAllowedDelta = Math.min(maxNode, maxPos - selectedPos);

  const handleLockNode = async () => {
    if (submitting || state.you.ready || state.you.bankrupt) return;
    setSubmitting(true);
    try {
      if (state.phase === 'BRIEFING') {
        synth.playNodeLock();
        await onReady();
      } else if (draftOrdersArray.length === 0) {
        synth.playTickReverse();
        await onReady();
      } else {
        synth.playNodeLock();
        await onSubmitOrders(draftOrdersArray, true);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const originalEdge = selectedStock.openPrice - selectedStock.currentOriginalPrice;
  const originalEdgePct = ((originalEdge / Math.max(selectedStock.openPrice, 1)) * 100).toFixed(2);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
      {/* Top Chrono HUD */}
      <header className="chrono-hud">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span className="badge badge-cyan" style={{ fontSize: 12 }}>
            {state.calendarLabel}
          </span>
          <span className={state.phase === 'BRIEFING' ? 'badge badge-amber' : 'badge badge-magenta'}>
            {state.phase === 'BRIEFING' ? 'PHASE 1 // 读取历史 BRIEFING' : 'PHASE 2 // 逆时交易 REVERSING'}
          </span>
          <span style={{ fontSize: 20, fontWeight: 800, color: 'var(--cyan)', letterSpacing: '0.06em' }}>
            ◄ {state.currentTimeLabel}
          </span>
          {state.timeRemainingSec !== null && (
            <span
              className={state.timeRemainingSec <= 5 ? 'badge badge-magenta' : 'badge badge-amber'}
              style={{ fontSize: 13 }}
            >
              ⏱ {state.timeRemainingSec}s
            </span>
          )}
        </div>

        {/* 13-Node Timeline Pips */}
        <div className="timeline-pips">
          {TIME_NODES.map((tn) => {
            let cls = 'pip';
            if (tn.node === 0) cls += ' pip-anchor';
            else if (state.phase === 'TRADING' && tn.node === state.currentNode) cls += ' pip-current';
            else if (state.phase === 'TRADING' && tn.node > state.currentNode) cls += ' pip-locked';
            return (
              <div key={tn.node} className={cls} title={`Node ${tn.node}: ${tn.time}`}>
                <span>{tn.time}</span>
              </div>
            );
          })}
        </div>

        {/* Player cash + controls */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <div style={{ textAlign: 'right', marginRight: 4 }}>
            <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>可用现金 CASH</div>
            <div style={{ fontSize: 15, fontWeight: 800, color: state.you.bankrupt ? 'var(--magenta)' : 'var(--emerald)' }}>
              ¥{state.you.cash.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
          </div>
          <button className="btn btn-sm" onClick={onToggleMute}>
            {muted ? '🔇 MUTE' : '🔊 SFX'}
          </button>
          <button className="btn btn-sm" onClick={() => { synth.playClick(); onOpenRulesModal(); }}>
            [?] RULES
          </button>
          <button className="btn btn-sm btn-magenta" onClick={() => { synth.playClick(); onOpenAgentModal(); }}>
            [AI] {state.gameId}
          </button>
        </div>
      </header>

      {/* Player Ready Strip */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '6px 16px',
          background: 'rgba(5, 8, 15, 0.85)',
          borderBottom: '1px solid var(--border-dim)',
          flexWrap: 'wrap'
        }}
      >
        <span className="text-muted" style={{ fontSize: 11 }}>TIMELINE PARTICIPANTS:</span>
        {state.players.map((p) => (
          <span
            key={p.id}
            className={`badge ${p.bankrupt ? 'badge-magenta' : p.ready ? 'badge-emerald' : ''}`}
          >
            {p.kind === 'bot' ? '🤖' : p.kind === 'ai_agent' ? '🧠' : '👤'} {p.name}{' '}
            {p.bankrupt ? '[破产]' : p.ready ? '[已锁定]' : '[思考中]'}
          </span>
        ))}
      </div>

      {/* Main 3-Column Trading Desk */}
      <div className="trading-grid">
        {/* LEFT: 5 Stocks Watchlist */}
        <aside style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div className="label" style={{ marginBottom: 0 }}>TEMPORAL TICKERS // 五只标的</div>
          {state.stocks.map((s) => {
            const isSelected = s.spec.id === selectedStock.spec.id;
            const dist = s.anomaly?.disturbance;
            const severe = dist === 'SEVERE' || dist === 'CRITICAL';
            const queued = currentDrafts[s.spec.id] ?? 0;
            const pct = s.originalIntradayChangePct;
            return (
              <div
                key={s.spec.id}
                className={`stock-card ${isSelected ? 'selected' : ''} ${severe ? 'anomaly-severe' : ''}`}
                onClick={() => { synth.playClick(); setSelectedStockId(s.spec.id); }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <span style={{ fontWeight: 800, color: 'var(--cyan)', fontSize: 14 }}>{s.spec.ticker}</span>{' '}
                    <span style={{ fontWeight: 600 }}>{s.spec.name}</span>
                  </div>
                  <span style={{ fontWeight: 700, color: pct >= 0 ? 'var(--emerald)' : 'var(--magenta)' }}>
                    {pct >= 0 ? '+' : ''}{pct.toFixed(1)}%
                  </span>
                </div>

                <div className="text-muted" style={{ fontSize: 10.5, marginTop: 2 }}>
                  λ={s.spec.lambda} · {s.spec.liquidityTier} LIQ · 原现价 ¥{s.currentOriginalPrice.toFixed(2)}
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 6, flexWrap: 'wrap', gap: 4 }}>
                  <span className={`badge ${s.yourPosition > 0 ? 'badge-emerald' : s.yourPosition < 0 ? 'badge-magenta' : ''}`}>
                    持仓: {s.yourPosition > 0 ? `+${s.yourPosition}` : s.yourPosition}
                  </span>
                  {queued !== 0 && (
                    <span className="badge badge-amber">
                      待提交: {queued > 0 ? `+${queued}` : queued}
                    </span>
                  )}
                  {s.anomaly && (
                    <span className={badgeClassForDisturbance(s.anomaly.disturbance)}>
                      扰动: {s.anomaly.disturbance}
                    </span>
                  )}
                </div>

                {s.anomaly && (
                  <div className="text-secondary" style={{ fontSize: 10.5, marginTop: 5, display: 'flex', justifyContent: 'space-between' }}>
                    <span>{FLOW_ZH[s.anomaly.netFlow]}</span>
                    <span>回响: {s.anomaly.lastNodeEcho}</span>
                  </div>
                )}
              </div>
            );
          })}
        </aside>

        {/* CENTER: Chart & Ledger */}
        <main style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="panel">
            <div className="panel-header" style={{ marginBottom: 8 }}>
              <div>
                <span style={{ fontSize: 16, fontWeight: 800 }}>{selectedStock.spec.ticker}</span> ·{' '}
                <span style={{ color: 'var(--text-primary)' }}>{selectedStock.spec.name}</span>{' '}
                <span className="text-muted" style={{ fontSize: 11 }}>({selectedStock.spec.nameEn})</span>
              </div>
              <span className="badge badge-amber">λ = {selectedStock.spec.lambda}</span>
            </div>

            <div className="text-secondary" style={{ fontSize: 12, marginBottom: 10 }}>
              {selectedStock.headlineZh} · <span className="text-muted">{selectedStock.spec.archetype}</span>
            </div>

            <ChartCanvas
              mode="trading"
              stock={selectedStock}
              currentNode={state.currentNode}
              height={320}
            />

            {/* Telemetry Strip */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))',
                gap: 8,
                marginTop: 12
              }}
            >
              <div style={{ padding: 8, border: '1px solid var(--border-dim)', borderRadius: 4, background: '#070b12' }}>
                <div className="label">09:30 开盘锚点</div>
                <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--amber)' }}>
                  ¥{selectedStock.openPrice.toFixed(2)}
                </div>
              </div>
              <div style={{ padding: 8, border: '1px solid var(--border-dim)', borderRadius: 4, background: '#070b12' }}>
                <div className="label">{state.currentTimeLabel} 原始参考价</div>
                <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--cyan)' }}>
                  ¥{selectedStock.currentOriginalPrice.toFixed(2)}
                </div>
              </div>
              <div style={{ padding: 8, border: '1px solid var(--border-dim)', borderRadius: 4, background: '#070b12' }}>
                <div className="label">原始套利空间 (开盘-现价)</div>
                <div style={{ fontSize: 16, fontWeight: 700, color: originalEdge >= 0 ? 'var(--emerald)' : 'var(--magenta)' }}>
                  {originalEdge >= 0 ? '+' : ''}¥{originalEdge.toFixed(2)} ({originalEdgePct}%)
                </div>
              </div>
              <div style={{ padding: 8, border: '1px solid var(--border-dim)', borderRadius: 4, background: '#070b12' }}>
                <div className="label">实际成交价</div>
                <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--magenta)' }}>
                  {selectedStock.anomaly ? `扰动 ${DISTURBANCE_ZH[selectedStock.anomaly.disturbance]}` : '时间线尚未收束'}
                </div>
              </div>
            </div>
          </div>

          {/* Open Mode Telemetry (when infoMode === 'open') */}
          {selectedStock.openTelemetry && selectedStock.openTelemetry.length > 0 && (
            <div className="panel">
              <div className="panel-header">
                <span>OPEN TIMELINE TELEMETRY // 已锁定节点公开净量</span>
                <span className="badge badge-cyan">OPEN MODE</span>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {selectedStock.openTelemetry.map((item) => (
                  <span key={item.node} className="badge">
                    {item.time}: 净量 {item.netVolume > 0 ? `+${item.netVolume}` : item.netVolume} (估 ¥{item.estimatedRewrittenPrice})
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Committed Orders Today */}
          <div className="panel">
            <div className="panel-header">
              <span>YOUR LOCKED ORDERS TODAY // 今日已锁定指令 ({state.you.committedOrdersToday.length})</span>
              <span className="text-muted" style={{ fontSize: 11 }}>不可撤销 · 结算按实际成交价</span>
            </div>
            {state.you.committedOrdersToday.length === 0 ? (
              <div className="text-muted">今日尚未提交任何时间线指令。</div>
            ) : (
              <div style={{ maxHeight: 185, overflowY: 'auto' }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>时间节点</th>
                      <th>标的</th>
                      <th>方向 / 股数</th>
                      <th>状态</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.you.committedOrdersToday.map((o) => (
                      <tr key={o.id}>
                        <td className="text-cyan">{o.time} (N{o.node})</td>
                        <td style={{ fontWeight: 700 }}>{o.stockId}</td>
                        <td style={{ color: o.quantity > 0 ? 'var(--emerald)' : 'var(--magenta)', fontWeight: 700 }}>
                          {o.quantity > 0 ? `买入/平空 +${o.quantity}` : `卖出/做空 ${o.quantity}`}
                        </td>
                        <td className="text-amber">等待 09:30 重放结算</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </main>

        {/* RIGHT: Briefing or Order Composer */}
        <aside className="trading-right-col" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {state.phase === 'BRIEFING' ? (
            <div className="panel">
              <div className="panel-header">
                <span>HISTORICAL BRIEFING // 原始历史简报</span>
                <span className="badge badge-amber">NODE 15:00 NEXT</span>
              </div>
              <p className="text-secondary" style={{ marginTop: 0 }}>
                所有参与者刚刚读取了完全相同的今日原始行情。请观察各标的的原始走势与市场冲击敏感度 λ，思考对手会在哪些节点出手！
              </p>
              <div style={{ display: 'grid', gap: 6, marginBottom: 14 }}>
                {state.stocks.map((s) => (
                  <div
                    key={s.spec.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      padding: '6px 8px',
                      border: '1px solid var(--border-dim)',
                      borderRadius: 4,
                      background: '#070b12'
                    }}
                  >
                    <span>
                      <strong className="text-cyan">{s.spec.ticker}</strong> {s.spec.name} (λ={s.spec.lambda})
                    </span>
                    <span style={{ color: s.originalIntradayChangePct >= 0 ? 'var(--emerald)' : 'var(--magenta)', fontWeight: 700 }}>
                      {s.openPrice.toFixed(1)} → {s.originalClosePrice.toFixed(1)} ({s.originalIntradayChangePct >= 0 ? '+' : ''}
                      {s.originalIntradayChangePct.toFixed(1)}%)
                    </span>
                  </div>
                ))}
              </div>

              <button
                className="btn btn-primary"
                style={{ width: '100%', padding: '12px 14px', fontSize: 13 }}
                disabled={submitting || state.you.ready || state.you.bankrupt}
                onClick={() => void handleLockNode()}
              >
                {state.you.ready
                  ? '✓ READY — 等待其他玩家进入 15:00...'
                  : '▶ READY TO ENTER 15:00 // 准备开始逆时交易'}
              </button>
            </div>
          ) : (
            <div className="panel">
              <div className="panel-header">
                <span>ORDER COMPOSER // {selectedStock.spec.ticker}</span>
                <span className="badge badge-cyan">{state.currentTimeLabel}</span>
              </div>

              {state.you.bankrupt ? (
                <div style={{ padding: 14, border: '1px solid var(--magenta)', borderRadius: 4, color: '#ff66a8' }}>
                  你的资金已耗尽（破产清算），本局剩余时间节点将自动跳过观察。
                </div>
              ) : (
                <>
                  <div
                    style={{
                      padding: '8px 10px',
                      borderRadius: 4,
                      border: '1px solid var(--border-dim)',
                      background: '#070b12',
                      marginBottom: 12,
                      fontSize: 11.5
                    }}
                  >
                    <div className="text-secondary">
                      单节点上限: ±{maxNode} 股 · 当前标的持仓: <strong>{selectedPos}</strong> / ±{maxPos}
                    </div>
                    <div className="text-muted" style={{ marginTop: 2 }}>
                      {originalEdge >= 0
                        ? `原始曲线低于开盘 ¥${originalEdge.toFixed(2)}（表面利好买入；若众筹买盘过重则会推高成交价）`
                        : `原始曲线高于开盘 ¥${Math.abs(originalEdge).toFixed(2)}（表面利好做空；若众筹做空过重则会压低成交价）`}
                    </div>
                  </div>

                  {/* Quick Delta Controls */}
                  <div className="label">调整本节点下单量 ({selectedStock.spec.ticker})</div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                    <span
                      style={{
                        fontSize: 22,
                        fontWeight: 800,
                        color:
                          selectedDraftQty > 0
                            ? 'var(--emerald)'
                            : selectedDraftQty < 0
                            ? 'var(--magenta)'
                            : 'var(--text-secondary)'
                      }}
                    >
                      {selectedDraftQty > 0
                        ? `+${selectedDraftQty} 股 (买入/平空)`
                        : selectedDraftQty < 0
                        ? `${selectedDraftQty} 股 (卖出/做空)`
                        : '0 股 (观望 HOLD)'}
                    </span>
                    {selectedPos !== 0 && (
                      <button
                        className="btn btn-sm btn-amber"
                        type="button"
                        disabled={state.you.ready}
                        onClick={() => {
                          synth.playClick();
                          setDraftQty(
                            selectedStock.spec.id,
                            Math.max(minAllowedDelta, Math.min(maxAllowedDelta, -selectedPos))
                          );
                        }}
                      >
                        平仓 CLOSE ({-selectedPos})
                      </button>
                    )}
                  </div>

                  <input
                    className="chrono-slider"
                    type="range"
                    min={minAllowedDelta}
                    max={maxAllowedDelta}
                    step={1}
                    disabled={state.you.ready}
                    value={Math.max(minAllowedDelta, Math.min(maxAllowedDelta, selectedDraftQty))}
                    onChange={(e) => setDraftQty(selectedStock.spec.id, Number(e.target.value))}
                  />

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 5, marginTop: 10 }}>
                    <button className="btn btn-sm btn-magenta" disabled={state.you.ready} onClick={() => setDraftQty(selectedStock.spec.id, minAllowedDelta)}>
                      -MAX
                    </button>
                    <button className="btn btn-sm" disabled={state.you.ready} onClick={() => setDraftQty(selectedStock.spec.id, selectedDraftQty - 25)}>
                      -25
                    </button>
                    <button className="btn btn-sm" disabled={state.you.ready} onClick={() => setDraftQty(selectedStock.spec.id, 0)}>
                      0
                    </button>
                    <button className="btn btn-sm" disabled={state.you.ready} onClick={() => setDraftQty(selectedStock.spec.id, selectedDraftQty + 25)}>
                      +25
                    </button>
                    <button className="btn btn-sm btn-emerald" disabled={state.you.ready} onClick={() => setDraftQty(selectedStock.spec.id, maxAllowedDelta)}>
                      +MAX
                    </button>
                  </div>

                  {/* Portfolio Quota Bars */}
                  <div style={{ marginTop: 14, display: 'grid', gap: 6 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
                      <span className="text-secondary">总风险敞口 GROSS EXPOSURE</span>
                      <span>{state.you.grossPosition} / {state.you.maxGrossPosition}</span>
                    </div>
                    <div style={{ height: 5, background: '#070b12', borderRadius: 3, overflow: 'hidden' }}>
                      <div
                        style={{
                          width: `${Math.min(100, (state.you.grossPosition / state.you.maxGrossPosition) * 100)}%`,
                          height: '100%',
                          background: 'var(--cyan)'
                        }}
                      />
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
                      <span className="text-secondary">今日成交额度 DAILY VOLUME</span>
                      <span>{state.you.dailyVolumeUsed} / {state.you.maxDailyVolume}</span>
                    </div>
                    <div style={{ height: 5, background: '#070b12', borderRadius: 3, overflow: 'hidden' }}>
                      <div
                        style={{
                          width: `${Math.min(100, (state.you.dailyVolumeUsed / state.you.maxDailyVolume) * 100)}%`,
                          height: '100%',
                          background: 'var(--amber)'
                        }}
                      />
                    </div>
                  </div>

                  {/* Draft Batch Queue across all 5 stocks */}
                  <div style={{ marginTop: 14, paddingTop: 10, borderTop: '1px solid var(--border-dim)' }}>
                    <div className="label">本节点批量待提交队列 ({draftOrdersArray.length})</div>
                    {draftOrdersArray.length === 0 ? (
                      <div className="text-muted" style={{ fontSize: 11.5 }}>未配置交易，锁定后将观望跳过本节点。</div>
                    ) : (
                      <div style={{ display: 'grid', gap: 4 }}>
                        {draftOrdersArray.map((o) => (
                          <div
                            key={o.stockId}
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              fontSize: 12,
                              padding: '4px 8px',
                              borderRadius: 3,
                              background: '#070b12',
                              border: '1px solid var(--border-dim)'
                            }}
                          >
                            <span>
                              <strong className="text-cyan">{o.stockId}</strong>{' '}
                              <span style={{ color: o.quantity > 0 ? 'var(--emerald)' : 'var(--magenta)' }}>
                                {o.quantity > 0 ? `+${o.quantity} 股` : `${o.quantity} 股`}
                              </span>
                            </span>
                            <button
                              className="btn btn-sm"
                              style={{ padding: '2px 6px' }}
                              disabled={state.you.ready}
                              onClick={() => setDraftQty(o.stockId, 0)}
                            >
                              ×
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {!validation.valid && (
                    <div style={{ marginTop: 10, color: 'var(--magenta)', fontSize: 11.5 }}>
                      ⚠ {validation.error}
                    </div>
                  )}

                  <button
                    className={`btn ${draftOrdersArray.length > 0 ? 'btn-primary' : 'btn-amber'}`}
                    style={{ width: '100%', padding: '12px 14px', marginTop: 14, fontSize: 13 }}
                    disabled={submitting || state.you.ready || !validation.valid}
                    onClick={() => void handleLockNode()}
                  >
                    {state.you.ready
                      ? `✓ LOCKED ${state.currentTimeLabel} — 等待其他玩家...`
                      : draftOrdersArray.length > 0
                      ? `⚡ COMMIT & LOCK ${state.currentTimeLabel} (${draftOrdersArray.length} 笔)`
                      : `⏭ HOLD & LOCK ${state.currentTimeLabel} (观望)`}
                  </button>
                </>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
