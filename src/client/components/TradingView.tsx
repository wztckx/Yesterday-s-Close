import React, { useMemo, useState } from 'react';
import { TIME_NODES } from '../../shared/constants.js';
import { getEffectiveStockLimits, validateOrderBatch } from '../../shared/engine.js';
import type {
  AnomalyTelemetry,
  AugmentTier,
  OrderInput,
  PlayerGameStateView,
  StockStateView
} from '../../shared/types.js';
import { synth } from '../audio/synth.js';
import { ChartCanvas } from './ChartCanvas.js';
import { ChronoHourglassSVG } from './ChronoHourglassSVG.js';

interface TradingViewProps {
  state: PlayerGameStateView;
  muted: boolean;
  onToggleMute: () => void;
  onSubmitOrders: (orders: OrderInput[], ready: boolean) => Promise<void>;
  onBriefingChoice: (choice: { leverage?: number; augmentId?: string }) => Promise<void>;
  onReady: () => Promise<void>;
  onLeaveSession: () => void;
  onOpenAgentModal: () => void;
  onOpenRulesModal: () => void;
}

const AUGMENT_TIER_STYLE: Record<AugmentTier, { label: string; border: string; badge: string }> = {
  silver: { label: '银级 SILVER', border: 'rgba(148, 163, 184, 0.72)', badge: 'badge-cyan' },
  gold: { label: '金级 GOLD', border: 'rgba(212, 162, 89, 0.85)', badge: 'badge-amber' },
  prismatic: { label: '棱彩 PRISMATIC', border: 'rgba(244, 63, 94, 0.9)', badge: 'badge-magenta' }
};

const DISTURBANCE_ZH: Record<AnomalyTelemetry['disturbance'], string> = {
  NONE: '平静 NONE',
  LOW: '微弱 LOW',
  MODERATE: '明显 MODERATE',
  SEVERE: '严重 SEVERE',
  CRITICAL: '剧烈 CRITICAL'
};

const DISTURBANCE_LEVEL: Record<AnomalyTelemetry['disturbance'], number> = {
  NONE: 0,
  LOW: 1,
  MODERATE: 3,
  SEVERE: 4,
  CRITICAL: 5
};

const FLOW_ZH: Record<AnomalyTelemetry['netFlow'], string> = {
  BALANCED: '多空均衡',
  SUSPECTED_INFLOW: '疑似净流入 ▲',
  STRONG_INFLOW: '强力净流入 ▲▲',
  SUSPECTED_OUTFLOW: '疑似净流出 ▼',
  STRONG_OUTFLOW: '强力净流出 ▼▼'
};

/** Compact inline SVG Sparkline for left-hand stock watchlist cards */
const StockSparkline: React.FC<{ stock: StockStateView; currentNode: number }> = ({
  stock,
  currentNode
}) => {
  const w = 86;
  const h = 28;
  const pts = stock.originalCurve;
  const vals = pts.map((p) => p.price);
  const minP = Math.min(...vals, stock.openPrice);
  const maxP = Math.max(...vals, stock.openPrice);
  const span = Math.max(0.5, maxP - minP);

  const toX = (n: number) => 2 + (n / 12) * (w - 4);
  const toY = (p: number) => 3 + ((maxP - p) / span) * (h - 6);

  const pathD = pts
    .map((pt, i) => `${i === 0 ? 'M' : 'L'}${toX(pt.node).toFixed(1)},${toY(pt.price).toFixed(1)}`)
    .join(' ');
  const anchorY = toY(stock.openPrice);
  const curPt = pts[currentNode] ?? pts[pts.length - 1];
  const isUp = stock.originalIntradayChangePct >= 0;

  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{ display: 'block', flexShrink: 0 }}>
      <line
        x1={2}
        x2={w - 2}
        y1={anchorY}
        y2={anchorY}
        stroke="rgba(212, 162, 89, 0.45)"
        strokeWidth={1}
        strokeDasharray="2 2"
      />
      <path
        d={pathD}
        fill="none"
        stroke={isUp ? '#38bdf8' : '#fb7185'}
        strokeWidth={1.5}
        strokeLinejoin="round"
      />
      <circle
        cx={toX(curPt.node)}
        cy={toY(curPt.price)}
        r={2.5}
        fill="#eef2f6"
        stroke="#38bdf8"
        strokeWidth={1}
      />
    </svg>
  );
};

/** 5-bar tactical signal meter for temporal disturbance */
const DisturbanceMeter: React.FC<{ disturbance: AnomalyTelemetry['disturbance'] }> = ({
  disturbance
}) => {
  const level = DISTURBANCE_LEVEL[disturbance];
  const color =
    level >= 4 ? 'var(--magenta)' : level >= 3 ? 'var(--amber)' : level >= 1 ? 'var(--cyan)' : 'var(--border-dim)';

  return (
    <div className="signal-bars" title={`扰动等级: ${DISTURBANCE_ZH[disturbance]}`}>
      {[1, 2, 3, 4, 5].map((bar) => (
        <span
          key={bar}
          className={`signal-bar ${bar <= level ? 'active' : ''}`}
          style={{
            height: 4 + bar * 2,
            background: bar <= level ? color : 'rgba(148, 163, 184, 0.14)',
            boxShadow: bar <= level && level >= 4 ? '0 0 6px rgba(244, 63, 94, 0.65)' : 'none'
          }}
        />
      ))}
    </div>
  );
};

export const TradingView: React.FC<TradingViewProps> = ({
  state,
  muted,
  onToggleMute,
  onSubmitOrders,
  onBriefingChoice,
  onReady,
  onLeaveSession,
  onOpenAgentModal,
  onOpenRulesModal
}) => {
  const [selectedStockId, setSelectedStockId] = useState<string>(state.stocks[0]?.spec.id || 'TITN');
  // Draft orders keyed by `${dayIndex}-${currentNode}` so 1s timer ticks NEVER wipe user input!
  const [draftsByKey, setDraftsByKey] = useState<Record<string, Record<string, number>>>({});
  const [submitting, setSubmitting] = useState(false);
  const [lockPulseKey, setLockPulseKey] = useState(0);
  const [confirmExit, setConfirmExit] = useState(false);
  const [bottomTab, setBottomTab] = useState<'orders' | 'pincer'>('orders');

  const handleExitClick = () => {
    synth.playClick();
    if (!confirmExit) {
      setConfirmExit(true);
      window.setTimeout(() => setConfirmExit(false), 3200);
      return;
    }
    onLeaveSession();
  };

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
      bankrupt: state.you.bankrupt,
      leverage: state.you.leverage,
      augment: state.you.selectedAugment
    });
  }, [
    draftOrdersArray,
    state.you.positions,
    state.you.dailyVolumeUsed,
    state.you.bankrupt,
    state.you.leverage,
    state.you.selectedAugment
  ]);

  const setDraftQty = (stockId: string, rawQty: number) => {
    const spec = state.stocks.find((s) => s.spec.id === stockId)?.spec;
    const limits = spec
      ? getEffectiveStockLimits(spec, state.you.leverage, state.you.selectedAugment)
      : { maxOrderPerNode: 100, maxPosition: 250 };
    const clamped = Math.max(-limits.maxOrderPerNode, Math.min(limits.maxOrderPerNode, Math.trunc(rawQty)));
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
  const effectiveSelectedLimits = getEffectiveStockLimits(
    selectedStock.spec,
    state.you.leverage,
    state.you.selectedAugment
  );
  const maxPos = effectiveSelectedLimits.maxPosition;
  const maxNode = effectiveSelectedLimits.maxOrderPerNode;
  const minAllowedDelta = Math.max(-maxNode, -maxPos - selectedPos);
  const maxAllowedDelta = Math.min(maxNode, maxPos - selectedPos);

  // Bidirectional zero-center meter math
  const clampedDraft = Math.max(minAllowedDelta, Math.min(maxAllowedDelta, selectedDraftQty));
  const meterSpan = Math.max(1, maxNode);
  const buyPct = clampedDraft > 0 ? Math.min(50, (clampedDraft / meterSpan) * 50) : 0;
  const sellPct = clampedDraft < 0 ? Math.min(50, (Math.abs(clampedDraft) / meterSpan) * 50) : 0;
  const closePosDelta = Math.max(minAllowedDelta, Math.min(maxAllowedDelta, -selectedPos));
  const closeMarkLeftPct = 50 + (closePosDelta / meterSpan) * 50;

  // Single-player causal impact preview
  const selfExecShift = (selectedStock.spec.lambda * clampedDraft) / 2;
  const selfCurveShift = selectedStock.spec.lambda * clampedDraft;

  // Countdown bar ratio
  const maxSec =
    state.phase === 'BRIEFING'
      ? Math.max(1, state.config.briefingDurationSec || 12)
      : Math.max(1, state.config.nodeDurationSec || 18);
  const timerPct =
    state.timeRemainingSec !== null ? Math.max(0, Math.min(100, (state.timeRemainingSec / maxSec) * 100)) : 100;
  const timerUrgent = state.timeRemainingSec !== null && state.timeRemainingSec <= 5;

  const handleLockNode = async () => {
    if (submitting || state.you.ready || state.you.bankrupt) return;
    setSubmitting(true);
    setLockPulseKey((k) => k + 1);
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
  const selectedDistScore = selectedStock.anomaly?.disturbanceScore ?? 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
      {/* Top Chrono HUD (Blue Room Tactical Chronometer) */}
      <header className="chrono-hud">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <ChronoHourglassSVG
            mode="inverted"
            disturbance={selectedDistScore}
            size={48}
            interactive
          />
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span className="badge badge-cyan">{state.calendarLabel}</span>
              <span className={state.phase === 'BRIEFING' ? 'badge badge-amber' : 'badge badge-cyan'}>
                {state.phase === 'BRIEFING' ? 'PHASE 1 // BRIEFING' : 'BLUE ROOM // INVERTED ◄'}
              </span>
              <span className={state.you.leverage > 1 ? 'badge badge-magenta' : 'badge badge-cyan'}>
                {state.you.leverage}x LEV
              </span>
              {state.you.selectedAugment && (
                <span className={`badge ${AUGMENT_TIER_STYLE[state.you.selectedAugment.tier].badge}`}>
                  ✦ {state.you.selectedAugment.nameZh}
                </span>
              )}
              {state.timeRemainingSec !== null && (
                <span className={timerUrgent ? 'badge badge-magenta' : 'badge badge-amber'}>
                  T-{state.timeRemainingSec}s
                </span>
              )}
            </div>
            <div
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: 21,
                fontWeight: 700,
                color: 'var(--text-primary)',
                letterSpacing: '0.12em',
                lineHeight: 1.15,
                marginTop: 2
              }}
            >
              <span className="text-cyan">◄</span> {state.currentTimeLabel}
              <span className="text-muted" style={{ fontSize: 11, marginLeft: 8, letterSpacing: '0.08em' }}>
                NODE {state.currentNode}/12
              </span>
            </div>
          </div>
        </div>

        {/* 13-Node Mechanical Timeline Track */}
        <div className="timeline-track">
          <div className="timeline-pips">
            {TIME_NODES.map((tn) => {
              let cls = 'pip';
              if (tn.node === 0) cls += ' pip-anchor';
              else if (state.phase === 'TRADING' && tn.node === state.currentNode) cls += ' pip-current';
              else if (state.phase === 'TRADING' && tn.node > state.currentNode) cls += ' pip-locked';
              return (
                <div key={tn.node} className={cls} title={`Node ${tn.node}: ${tn.time}`}>
                  <span>{tn.node === 0 ? `⚓${tn.time}` : tn.time}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Player cash + controls */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <div style={{ textAlign: 'right', marginRight: 6 }}>
            <div className="label" style={{ marginBottom: 0, fontSize: 9.5 }}>LIQUID CAPITAL // 可用现金</div>
            <div
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: 16,
                fontWeight: 700,
                color: state.you.bankrupt ? 'var(--magenta-bright)' : 'var(--emerald-bright)'
              }}
            >
              ¥{state.you.cash.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
          </div>
          <button className="btn btn-sm" onClick={onToggleMute}>
            {muted ? 'MUTE' : 'SFX ON'}
          </button>
          <button className="btn btn-sm" onClick={() => { synth.playClick(); onOpenRulesModal(); }}>
            [?] RULES
          </button>
          <button className="btn btn-sm btn-magenta" onClick={() => { synth.playClick(); onOpenAgentModal(); }}>
            [AI] {state.gameId}
          </button>
          <button
            className={`btn btn-sm ${confirmExit ? 'btn-magenta' : ''}`}
            onClick={handleExitClick}
            title="提前结束本局并返回大厅"
          >
            {confirmExit ? '确认撤离?' : '⎋ EXIT'}
          </button>
        </div>

        {/* Full-width 2px Countdown Progress Rail */}
        {state.timeRemainingSec !== null && (
          <div className="hud-timer-track">
            <div
              className={`hud-timer-fill ${timerUrgent ? 'urgent' : ''}`}
              style={{ width: `${timerPct}%` }}
            />
          </div>
        )}
      </header>

      {/* Player Ready Strip */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '6px 18px',
          background: 'rgba(6, 9, 13, 0.78)',
          borderBottom: '1px solid var(--border-dim)',
          flexWrap: 'wrap'
        }}
      >
        <span className="label" style={{ margin: 0, fontSize: 10 }}>OPERATIVES:</span>
        {state.players.map((p) => (
          <span
            key={p.id}
            className={`badge ${p.bankrupt ? 'badge-magenta' : p.ready ? 'badge-emerald' : ''}`}
          >
            {p.kind === 'bot' ? '◈' : p.kind === 'ai_agent' ? '◆' : '●'} {p.name}{' '}
            <span className="text-muted">
              {p.bankrupt ? '[LIQUIDATED]' : p.ready ? '[LOCKED]' : '[ACTIVE]'}
            </span>
          </span>
        ))}
      </div>

      {/* Main 3-Column Trading Desk */}
      <div className="trading-grid">
        {/* LEFT: 5 Stocks Watchlist with Sparklines & Signal Meters */}
        <aside style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="label" style={{ marginBottom: 0 }}>TEMPORAL TICKERS // 五只标的</span>
            <span className="text-muted font-mono" style={{ fontSize: 10 }}>SPARKLINE · λ</span>
          </div>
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
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                      <span
                        style={{
                          fontFamily: 'var(--font-display)',
                          fontWeight: 700,
                          color: 'var(--cyan-bright)',
                          fontSize: 14,
                          letterSpacing: '0.08em'
                        }}
                      >
                        {s.spec.ticker}
                      </span>
                      <span style={{ fontWeight: 600, fontSize: 12.5 }}>{s.spec.name}</span>
                    </div>
                    <div className="text-muted font-mono" style={{ fontSize: 10.5, marginTop: 2 }}>
                      λ={s.spec.lambda} · ¥{s.currentOriginalPrice.toFixed(2)}{' '}
                      <span style={{ color: pct >= 0 ? 'var(--emerald-bright)' : 'var(--magenta-bright)', fontWeight: 600 }}>
                        ({pct >= 0 ? '+' : ''}{pct.toFixed(1)}%)
                      </span>
                    </div>
                  </div>
                  <StockSparkline stock={s} currentNode={state.currentNode} />
                </div>

                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginTop: 7,
                    paddingTop: 6,
                    borderTop: '1px solid rgba(148, 163, 184, 0.08)',
                    gap: 6
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                    <span className={`badge ${s.yourPosition > 0 ? 'badge-emerald' : s.yourPosition < 0 ? 'badge-magenta' : ''}`}>
                      POS {s.yourPosition > 0 ? `+${s.yourPosition}` : s.yourPosition}
                    </span>
                    {queued !== 0 && (
                      <span className="badge badge-amber">
                        DRAFT {queued > 0 ? `+${queued}` : queued}
                      </span>
                    )}
                  </div>
                  {s.anomaly && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span className="text-muted font-mono" style={{ fontSize: 9.5 }}>
                        {s.anomaly.disturbance}
                      </span>
                      <DisturbanceMeter disturbance={s.anomaly.disturbance} />
                    </div>
                  )}
                </div>

                {s.anomaly && (
                  <div
                    className="text-secondary font-mono"
                    style={{ fontSize: 10, marginTop: 4, display: 'flex', justifyContent: 'space-between' }}
                  >
                    <span>{FLOW_ZH[s.anomaly.netFlow]}</span>
                    <span className="text-muted">ECHO: {s.anomaly.lastNodeEcho}</span>
                  </div>
                )}
              </div>
            );
          })}
        </aside>

        {/* CENTER: Proving Window Chart & Ledger */}
        <main style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="panel-ornate">
            <div className="panel-header" style={{ marginBottom: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
                  {selectedStock.spec.ticker}
                </span>
                <span className="text-secondary" style={{ fontSize: 12 }}>{selectedStock.spec.name}</span>
                <span className="text-muted font-mono" style={{ fontSize: 10.5 }}>
                  // {selectedStock.spec.nameEn}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span className="badge badge-amber">λ = {selectedStock.spec.lambda}</span>
                <span className="badge">{selectedStock.spec.liquidityTier} LIQ</span>
              </div>
            </div>

            <div className="text-secondary" style={{ fontSize: 12, marginBottom: 10 }}>
              {selectedStock.headlineZh} · <span className="text-muted">{selectedStock.spec.archetype}</span>
            </div>

            <ChartCanvas
              mode="trading"
              stock={selectedStock}
              currentNode={state.currentNode}
              draftQuantity={clampedDraft}
              lockPulseKey={lockPulseKey}
              height={325}
            />

            {/* Recessed Telemetry Strip */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))',
                gap: 8,
                marginTop: 12
              }}
            >
              <div className="tenet-stat-cell" style={{ borderTopColor: 'rgba(212, 162, 89, 0.55)' }}>
                <div className="label">09:30 开盘锚点</div>
                <div className="font-mono text-amber" style={{ fontSize: 16, fontWeight: 700 }}>
                  ¥{selectedStock.openPrice.toFixed(2)}
                </div>
              </div>
              <div className="tenet-stat-cell" style={{ borderTopColor: 'rgba(56, 189, 248, 0.55)' }}>
                <div className="label">{state.currentTimeLabel} 原始参考价</div>
                <div className="font-mono text-cyan" style={{ fontSize: 16, fontWeight: 700 }}>
                  ¥{selectedStock.currentOriginalPrice.toFixed(2)}
                </div>
              </div>
              <div
                className="tenet-stat-cell"
                style={{
                  borderTopColor: originalEdge >= 0 ? 'rgba(16, 185, 129, 0.55)' : 'rgba(244, 63, 94, 0.55)'
                }}
              >
                <div className="label">原始套利空间 (开盘-现价)</div>
                <div
                  className="font-mono"
                  style={{
                    fontSize: 15,
                    fontWeight: 700,
                    color: originalEdge >= 0 ? 'var(--emerald-bright)' : 'var(--magenta-bright)'
                  }}
                >
                  {originalEdge >= 0 ? '+' : ''}¥{originalEdge.toFixed(2)} ({originalEdgePct}%)
                </div>
              </div>
              <div className="tenet-stat-cell" style={{ borderTopColor: 'rgba(244, 63, 94, 0.55)' }}>
                <div className="label">时间线扰动状态</div>
                <div className="font-mono text-magenta" style={{ fontSize: 13, fontWeight: 700 }}>
                  {selectedStock.anomaly ? DISTURBANCE_ZH[selectedStock.anomaly.disturbance] : '尚未收束'}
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

          {/* Bottom Main Panel: 2x2 Temporal Pincer Intel during BRIEFING, tabbed Orders / Pincer during TRADING */}
          {(() => {
            const showPincer =
              state.activeForwardBots.length > 0 && (state.phase === 'BRIEFING' || bottomTab === 'pincer');
            return (
              <div className="panel">
                <div className="panel-header">
                  <span>
                    {showPincer
                      ? `⚡ TEMPORAL PINCER // 今日正向时间势力 (24微步 · ${state.activeForwardBots.length} ACTIVE)`
                      : `LOCKED ORDERS // 今日已锁定指令 (${state.you.committedOrdersToday.length})`}
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {state.phase === 'TRADING' && state.activeForwardBots.length > 0 ? (
                      <>
                        <button
                          type="button"
                          className={`btn btn-sm ${bottomTab === 'orders' ? 'btn-primary' : ''}`}
                          onClick={() => setBottomTab('orders')}
                        >
                          已锁指令 ({state.you.committedOrdersToday.length})
                        </button>
                        <button
                          type="button"
                          className={`btn btn-sm ${bottomTab === 'pincer' ? 'btn-primary' : ''}`}
                          onClick={() => setBottomTab('pincer')}
                        >
                          ⚡ 正向势力 ({state.activeForwardBots.length})
                        </button>
                      </>
                    ) : (
                      <span className="text-muted font-mono" style={{ fontSize: 10.5 }}>
                        {showPincer ? 'FORWARD CAUSAL ACTORS · 09:40 → 15:00' : 'IRREVERSIBLE · SETTLED AT 09:30'}
                      </span>
                    )}
                  </div>
                </div>

                {showPincer ? (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
                    {state.activeForwardBots.map((fb) => (
                      <div
                        key={fb.id}
                        className="tenet-stat-cell"
                        style={{
                          padding: '8px 10px',
                          borderTopColor: fb.isPermanent
                            ? 'rgba(244, 63, 94, 0.65)'
                            : 'rgba(212, 162, 89, 0.65)'
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                          <span style={{ fontWeight: 700, fontSize: 12 }}>
                            {fb.isPermanent ? '🌊 ' : '► '}
                            {fb.labelZh}
                          </span>
                          <span className={`badge ${fb.isPermanent ? 'badge-magenta' : 'badge-amber'}`}>
                            {fb.isPermanent ? '常驻正反馈' : `${fb.leverage}x · 正向BOT`}
                          </span>
                        </div>
                        <div className="text-secondary" style={{ fontSize: 11, marginTop: 3 }}>
                          {fb.strategySummary}
                        </div>
                        <div className="font-mono text-muted" style={{ fontSize: 10, marginTop: 3 }}>
                          触发: {fb.triggerHint}
                          {fb.focusStockIds && fb.focusStockIds.length > 0
                            ? ` · 关注: ${fb.focusStockIds.join(', ')}`
                            : ''}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : state.you.committedOrdersToday.length === 0 ? (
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
                            <td style={{ color: o.quantity > 0 ? 'var(--emerald-bright)' : 'var(--magenta-bright)', fontWeight: 700 }}>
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
            );
          })()}
        </main>

        {/* RIGHT: Briefing or Order Composer */}
        <aside className="trading-right-col" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {state.phase === 'BRIEFING' ? (
            <div className="panel">
              <div className="panel-header">
                <span>HISTORICAL BRIEFING // 原始历史简报</span>
                <span className="badge badge-amber">15:00 NEXT</span>
              </div>
              <p className="text-secondary" style={{ marginTop: 0 }}>
                所有参与者刚刚读取了完全相同的今日原始行情。请选定今日杠杆与海克斯策略，观察正向时间势力布局，准备进入 15:00 逆向交易！
              </p>

              {/* Daily Random Market Event Banner */}
              {state.marketEvent && (
                <div
                  className="tenet-stat-cell"
                  style={{
                    marginBottom: 12,
                    padding: '9px 11px',
                    borderTopColor:
                      state.marketEvent.severity === 'HIGH'
                        ? 'rgba(244, 63, 94, 0.85)'
                        : state.marketEvent.severity === 'MODERATE'
                        ? 'rgba(212, 162, 89, 0.8)'
                        : 'rgba(56, 189, 248, 0.6)'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontWeight: 700, fontSize: 12.5 }}>
                      ⚡ 今日市场事件：{state.marketEvent.nameZh}
                    </span>
                    <span
                      className={`badge ${
                        state.marketEvent.severity === 'HIGH'
                          ? 'badge-magenta'
                          : state.marketEvent.severity === 'MODERATE'
                          ? 'badge-amber'
                          : 'badge-cyan'
                      }`}
                    >
                      {state.marketEvent.badgeText}
                    </span>
                  </div>
                  <div className="text-secondary" style={{ fontSize: 11.5, marginTop: 4 }}>
                    {state.marketEvent.description}
                  </div>
                </div>
              )}

              {/* Daily Leverage Selector (1x / 2x / 3x / [4x]) */}
              <div style={{ marginBottom: 12 }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: 6
                  }}
                >
                  <span className="font-mono text-cyan" style={{ fontSize: 11, fontWeight: 700 }}>
                    ⚖️ LEVERAGE // 选择今日杠杆
                  </span>
                  <span className="font-mono text-muted" style={{ fontSize: 10.5 }}>
                    总仓限 ±{state.you.maxGrossPosition} · 日额 {state.you.maxDailyVolume}
                  </span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: `repeat(${state.you.maxLeverage}, 1fr)`, gap: 6 }}>
                  {Array.from({ length: state.you.maxLeverage }, (_, idx) => idx + 1).map((lev) => {
                    const active = state.you.leverage === lev;
                    return (
                      <button
                        key={lev}
                        type="button"
                        className={`btn btn-sm ${active ? (lev >= 3 ? 'btn-magenta' : 'btn-primary') : ''}`}
                        disabled={state.you.ready || state.you.bankrupt}
                        onClick={() => {
                          synth.playClick();
                          void onBriefingChoice({ leverage: lev });
                        }}
                      >
                        {lev}x {lev === 1 ? '稳健' : lev === 2 ? '进取' : lev === 3 ? '搏命' : '超频'}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Daily Hex-Augment 3-Choose-1 */}
              {state.you.offeredAugments.length > 0 && (
                <div style={{ marginBottom: 12 }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: 6
                    }}
                  >
                    <span className="font-mono text-amber" style={{ fontSize: 11, fontWeight: 700 }}>
                      ✦ HEX AUGMENT // 今日投资策略三选一
                    </span>
                    <span className={`badge ${AUGMENT_TIER_STYLE[state.you.offeredAugments[0].tier].badge}`}>
                      {AUGMENT_TIER_STYLE[state.you.offeredAugments[0].tier].label}
                    </span>
                  </div>
                  <div style={{ display: 'grid', gap: 6 }}>
                    {state.you.offeredAugments.map((aug) => {
                      const isSelected = state.you.selectedAugment?.id === aug.id;
                      const tierStyle = AUGMENT_TIER_STYLE[aug.tier];
                      return (
                        <button
                          key={aug.id}
                          type="button"
                          disabled={state.you.ready || state.you.bankrupt}
                          onClick={() => {
                            synth.playClick();
                            void onBriefingChoice({ augmentId: aug.id });
                          }}
                          style={{
                            textAlign: 'left',
                            padding: '8px 10px',
                            background: isSelected ? 'rgba(56, 189, 248, 0.14)' : 'rgba(8, 12, 18, 0.72)',
                            border: `1px solid ${isSelected ? tierStyle.border : 'rgba(148, 163, 184, 0.22)'}`,
                            borderLeftWidth: isSelected ? 3 : 1,
                            borderRadius: 2,
                            cursor: state.you.ready ? 'default' : 'pointer',
                            color: 'inherit'
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                            <span style={{ fontWeight: 700, fontSize: 12 }}>
                              {isSelected ? '◆ ' : '◇ '}
                              {aug.nameZh}
                            </span>
                            <span className={`badge ${tierStyle.badge}`}>{aug.badgeText}</span>
                          </div>
                          <div className="text-secondary" style={{ fontSize: 11, marginTop: 3 }}>
                            {aug.summary}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
              <button
                className="btn btn-primary btn-sheen"
                style={{ width: '100%', padding: '12px 14px', fontSize: 12.5, marginTop: 4 }}
                disabled={submitting || state.you.ready || state.you.bankrupt}
                onClick={() => void handleLockNode()}
              >
                {state.you.ready
                  ? '✓ READY — 等待其他玩家进入 15:00...'
                  : '◄ ENTER BLUE ROOM 15:00 // 开启逆时交易'}
              </button>
            </div>
          ) : (
            <div className="panel">
              <div className="panel-header">
                <span>ORDER COMPOSER // {selectedStock.spec.ticker}</span>
                <span className="badge badge-cyan">{state.currentTimeLabel}</span>
              </div>

              {state.you.bankrupt ? (
                <div style={{ padding: 14, border: '1px solid var(--magenta)', borderRadius: 2, color: 'var(--magenta-bright)' }}>
                  你的资金已耗尽（破产清算），本局剩余时间节点将自动跳过观察。
                </div>
              ) : (
                <>
                  <div className="tenet-stat-cell" style={{ marginBottom: 12, fontSize: 11.5 }}>
                    <div className="text-secondary font-mono">
                      单节点上限 ±{maxNode} · 当前持仓 <strong className="text-primary">{selectedPos}</strong> / ±{maxPos}
                    </div>
                    <div className="text-muted" style={{ marginTop: 3 }}>
                      {originalEdge >= 0
                        ? `原始曲线低于开盘 ¥${originalEdge.toFixed(2)}（表面利好买入；众筹买盘过重将推高成交价）`
                        : `原始曲线高于开盘 ¥${Math.abs(originalEdge).toFixed(2)}（表面利好做空；众筹做空过重将压低成交价）`}
                    </div>
                  </div>

                  {/* Quick Delta Readout */}
                  <div className="label">下单量控制 ({selectedStock.spec.ticker})</div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                    <span
                      className="font-mono"
                      style={{
                        fontSize: 21,
                        fontWeight: 700,
                        color:
                          clampedDraft > 0
                            ? 'var(--emerald-bright)'
                            : clampedDraft < 0
                            ? 'var(--magenta-bright)'
                            : 'var(--text-secondary)'
                      }}
                    >
                      {clampedDraft > 0
                        ? `+${clampedDraft} 股 (买入)`
                        : clampedDraft < 0
                        ? `${clampedDraft} 股 (做空)`
                        : '0 股 (HOLD)'}
                    </span>
                    {selectedPos !== 0 && (
                      <button
                        className="btn btn-sm btn-amber"
                        type="button"
                        disabled={state.you.ready}
                        onClick={() => {
                          synth.playClick();
                          setDraftQty(selectedStock.spec.id, closePosDelta);
                        }}
                      >
                        平仓 ({closePosDelta > 0 ? `+${closePosDelta}` : closePosDelta})
                      </button>
                    )}
                  </div>

                  {/* Bidirectional Zero-Center Visual Energy Bar */}
                  <div className="bidir-meter" aria-hidden="true">
                    <div className="bidir-zero" />
                    {sellPct > 0 && (
                      <div
                        className="bidir-fill-sell"
                        style={{ right: '50%', width: `${sellPct}%` }}
                      />
                    )}
                    {buyPct > 0 && (
                      <div
                        className="bidir-fill-buy"
                        style={{ left: '50%', width: `${buyPct}%` }}
                      />
                    )}
                    {selectedPos !== 0 && (
                      <div
                        className="bidir-close-mark"
                        style={{ left: `${Math.max(2, Math.min(98, closeMarkLeftPct))}%` }}
                        title="平仓零位刻度"
                      />
                    )}
                  </div>

                  <input
                    className="chrono-slider"
                    type="range"
                    min={minAllowedDelta}
                    max={maxAllowedDelta}
                    step={1}
                    disabled={state.you.ready}
                    value={clampedDraft}
                    onChange={(e) => setDraftQty(selectedStock.spec.id, Number(e.target.value))}
                  />

                  {/* Single-Player Causal Impact Preview */}
                  <div
                    className="font-mono"
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: 10.5,
                      marginTop: 6,
                      padding: '5px 8px',
                      background: 'rgba(6, 9, 14, 0.72)',
                      border: '1px solid var(--border-dim)',
                      borderRadius: 2
                    }}
                  >
                    <span className="text-muted">单人因果冲击预估:</span>
                    <span
                      style={{
                        color:
                          clampedDraft > 0
                            ? 'var(--emerald-bright)'
                            : clampedDraft < 0
                            ? 'var(--magenta-bright)'
                            : 'var(--text-muted)'
                      }}
                    >
                      成交 {selfExecShift >= 0 ? '+' : ''}¥{selfExecShift.toFixed(2)} · 后续{' '}
                      {selfCurveShift >= 0 ? '+' : ''}¥{selfCurveShift.toFixed(2)}
                    </span>
                  </div>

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
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5 }} className="font-mono">
                      <span className="text-secondary">GROSS EXPOSURE // 总风险敞口</span>
                      <span>{state.you.grossPosition} / {state.you.maxGrossPosition}</span>
                    </div>
                    <div style={{ height: 4, background: '#06090e', borderRadius: 1, overflow: 'hidden' }}>
                      <div
                        style={{
                          width: `${Math.min(100, (state.you.grossPosition / state.you.maxGrossPosition) * 100)}%`,
                          height: '100%',
                          background: 'var(--cyan)',
                          transition: 'width 0.25s ease'
                        }}
                      />
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5 }} className="font-mono">
                      <span className="text-secondary">DAILY VOLUME // 今日成交额度</span>
                      <span>{state.you.dailyVolumeUsed} / {state.you.maxDailyVolume}</span>
                    </div>
                    <div style={{ height: 4, background: '#06090e', borderRadius: 1, overflow: 'hidden' }}>
                      <div
                        style={{
                          width: `${Math.min(100, (state.you.dailyVolumeUsed / state.you.maxDailyVolume) * 100)}%`,
                          height: '100%',
                          background: 'var(--amber)',
                          transition: 'width 0.25s ease'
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
                              padding: '5px 8px',
                              borderRadius: 2,
                              background: '#06090e',
                              border: '1px solid var(--border-dim)'
                            }}
                            className="font-mono"
                          >
                            <span>
                              <strong className="text-cyan">{o.stockId}</strong>{' '}
                              <span style={{ color: o.quantity > 0 ? 'var(--emerald-bright)' : 'var(--magenta-bright)' }}>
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
                    <div style={{ marginTop: 10, color: 'var(--magenta-bright)', fontSize: 11.5 }}>
                      ⚠ {validation.error}
                    </div>
                  )}

                  <button
                    className={`btn btn-sheen ${draftOrdersArray.length > 0 ? 'btn-primary' : 'btn-amber'}`}
                    style={{ width: '100%', padding: '12px 14px', marginTop: 14, fontSize: 12.5 }}
                    disabled={submitting || state.you.ready || !validation.valid}
                    onClick={() => void handleLockNode()}
                  >
                    {state.you.ready
                      ? `✓ LOCKED ${state.currentTimeLabel} — 等待其他玩家...`
                      : draftOrdersArray.length > 0
                      ? `⚡ COMMIT & LOCK ${state.currentTimeLabel} (${draftOrdersArray.length} 笔)`
                      : `◄ HOLD & LOCK ${state.currentTimeLabel} (观望)`}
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
