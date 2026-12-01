import React, { useEffect, useMemo, useRef, useState } from 'react';
import { synth } from '../audio/synth.js';

interface LobbyClosingBellConsoleProps {
  canLaunch: boolean;
  isHost: boolean;
  playerCount: number;
  onLaunch: () => Promise<void>;
}

interface Candle {
  minute: number; // 0..59 (14:00 .. 14:59)
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

const TOTAL_SIM_SECONDS = 3600; // 14:00:00 -> 15:00:00
const PRE_HISTORY_MINUTES = 60; // 13:00 -> 14:00 already plotted on entry
const TOTAL_CHART_MINUTES = PRE_HISTORY_MINUTES + 60; // 13:00 -> 15:00 (120 1m candles)

const DIAL_TICKS = Array.from({ length: 60 }, (_, i) => ({
  i,
  angle: i * 6,
  isMajor: i % 5 === 0,
  isCardinal: i % 15 === 0
}));

/** Deterministic afternoon session candles (13:00 -> 15:00, 120 1m bars) */
function generateClosingHourCandles(seed = 1500): Candle[] {
  let s = seed;
  const rand = () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };

  const candles: Candle[] = [];
  let price = 98.6;

  for (let m = 0; m < TOTAL_CHART_MINUTES; m++) {
    const open = price;
    // Gentle afternoon trend in 13:00-14:00, livelier pre-close volatility after 14:40
    const isFinalStretch = m > PRE_HISTORY_MINUTES + 40;
    const volatility = isFinalStretch ? 0.58 : m < PRE_HISTORY_MINUTES ? 0.34 : 0.4;
    const trendBias = m < 35 ? 0.04 : m < PRE_HISTORY_MINUTES ? -0.02 : isFinalStretch ? 0.03 : 0;
    const drift = (rand() - 0.5 + trendBias) * (isFinalStretch ? 0.52 : 0.34);
    const close = Number(Math.max(94.5, Math.min(106.2, open + drift + (rand() - 0.5) * volatility)).toFixed(2));
    const wickUp = rand() * volatility * 0.62;
    const wickDn = rand() * volatility * 0.62;
    const high = Number((Math.max(open, close) + wickUp).toFixed(2));
    const low = Number((Math.min(open, close) - wickDn).toFixed(2));
    const volume = Math.round(16 + rand() * (isFinalStretch ? 82 : 44));

    candles.push({ minute: m, open, high, low, close, volume });
    price = close;
  }
  return candles;
}

function formatClock(simSeconds: number): { hhmm: string; ss: string } {
  const clamped = Math.max(0, Math.min(TOTAL_SIM_SECONDS, Math.floor(simSeconds)));
  if (clamped >= TOTAL_SIM_SECONDS) {
    return { hhmm: '15:00', ss: '00' };
  }
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return {
    hhmm: `14:${String(mins).padStart(2, '0')}`,
    ss: String(secs).padStart(2, '0')
  };
}

export const LobbyClosingBellConsole: React.FC<LobbyClosingBellConsoleProps> = ({
  canLaunch,
  isHost,
  playerCount,
  onLaunch
}) => {
  const [simSeconds, setSimSeconds] = useState<number>(0);
  const [holding, setHolding] = useState<boolean>(false);
  const [sealed, setSealed] = useState<boolean>(false);

  const holdingRef = useRef(false);
  const sealedRef = useRef(false);
  const simSecondsRef = useRef(0);
  const holdStartSecondsRef = useRef(0);
  const lastTickSoundRef = useRef(0);
  const launchedRef = useRef(false);

  const candles = useMemo(() => generateClosingHourCandles(1500), []);

  // Main animation loop: real-time 1x ticking when idle, smooth clockwise acceleration when held
  useEffect(() => {
    let rafId = 0;
    let lastNow = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.08, Math.max(0, (now - lastNow) / 1000));
      lastNow = now;

      if (!sealedRef.current) {
        let next = simSecondsRef.current;

        if (holdingRef.current && canLaunch) {
          // Remaining seconds covered in ~3.2s with smooth ease-in acceleration
          const remainingFromStart = Math.max(60, TOTAL_SIM_SECONDS - holdStartSecondsRef.current);
          const progress = Math.max(
            0,
            Math.min(1, (next - holdStartSecondsRef.current) / remainingFromStart)
          );
          const speedMultiplier = 0.65 + progress * 0.85;
          const rate = (remainingFromStart / 3.2) * speedMultiplier;
          next = Math.min(TOTAL_SIM_SECONDS, next + rate * dt);

          // Steady 1 beat/sec (1000ms) pendulum Tick-Tock cadence while accelerating
          if (now - lastTickSoundRef.current >= 1000) {
            synth.playClockTick(true);
            lastTickSoundRef.current = now;
          }
        } else {
          // Real-time 1 second per second clockwise tick, capped just before 15:00 until player launches
          next = Math.min(TOTAL_SIM_SECONDS - 1, next + dt);
        }

        simSecondsRef.current = next;
        setSimSeconds(next);

        if (next >= TOTAL_SIM_SECONDS && !launchedRef.current) {
          sealedRef.current = true;
          launchedRef.current = true;
          holdingRef.current = false;
          setHolding(false);
          setSealed(true);
          synth.playClockTick(true);
          void Promise.resolve(onLaunch()).catch(() => {
            // Reset if launch fails
            sealedRef.current = false;
            launchedRef.current = false;
            setSealed(false);
            simSecondsRef.current = Math.min(simSecondsRef.current, TOTAL_SIM_SECONDS - 60);
          });
        }
      }

      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [canLaunch, onLaunch]);

  const beginHold = () => {
    if (!canLaunch || sealedRef.current) return;
    holdingRef.current = true;
    holdStartSecondsRef.current = simSecondsRef.current;
    setHolding(true);
    synth.playClockTick(true);
    lastTickSoundRef.current = performance.now();
  };

  const endHold = () => {
    if (!holdingRef.current) return;
    holdingRef.current = false;
    setHolding(false);
  };

  // Clock hand geometry (14:00 -> 15:00)
  const progress = Math.max(0, Math.min(1, simSeconds / TOTAL_SIM_SECONDS));
  const hourAngle = 60 + progress * 30; // 2:00 (60deg) -> 3:00 (90deg)
  const minuteAngle = progress * 360; // 0deg -> 360deg clockwise
  const secondAngle = (simSeconds % 60) * 6;
  const { hhmm, ss } = formatClock(simSeconds);

  // Progress arc stroke
  const ringRadius = 74;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - progress);

  // Synced live K-line calculation (60 pre-history 13:00-14:00 bars + live 14:00-15:00 bars)
  const completedLiveMinutes = Math.min(60, Math.floor(simSeconds / 60));
  const totalCompletedBars = PRE_HISTORY_MINUTES + completedLiveMinutes;
  const fracInMinute = (simSeconds % 60) / 60;

  const visibleCandles = useMemo(() => {
    const list: Candle[] = [];
    for (let i = 0; i < totalCompletedBars; i++) {
      list.push(candles[i]);
    }
    if (totalCompletedBars < TOTAL_CHART_MINUTES) {
      const liveBase = candles[totalCompletedBars];
      // Subtle live price oscillation within the current minute candle
      const wave = Math.sin(simSeconds * 3.1) * 0.14 + Math.cos(simSeconds * 1.7) * 0.08;
      const curClose = Number(
        (liveBase.open + (liveBase.close - liveBase.open) * fracInMinute + wave).toFixed(2)
      );
      const curHigh = Math.max(liveBase.open, curClose, liveBase.open + (liveBase.high - liveBase.open) * fracInMinute);
      const curLow = Math.min(liveBase.open, curClose, liveBase.open - (liveBase.open - liveBase.low) * fracInMinute);
      list.push({
        minute: liveBase.minute,
        open: liveBase.open,
        high: Number(curHigh.toFixed(2)),
        low: Number(curLow.toFixed(2)),
        close: curClose,
        volume: Math.max(4, Math.round(liveBase.volume * Math.max(0.15, fracInMinute)))
      });
    }
    return list;
  }, [candles, totalCompletedBars, fracInMinute, simSeconds]);

  const latestCandle = visibleCandles[visibleCandles.length - 1] ?? candles[0];
  const openRefPrice = candles[0].open;
  const changePct = ((latestCandle.close - openRefPrice) / openRefPrice) * 100;
  const isUp = changePct >= 0;

  // Chart coordinate projection
  const chartW = 540;
  const chartH = 148;
  const padL = 8;
  const padR = 46;
  const padT = 14;
  const padB = 22;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;

  const minP = 94.0;
  const maxP = 107.0;
  const yOf = (price: number) => padT + ((maxP - price) / (maxP - minP)) * plotH;
  const xOf = (idx: number) => padL + ((idx + 0.5) / TOTAL_CHART_MINUTES) * plotW;

  const statusPrompt = sealed
    ? '15:00 收盘落锁 · 正在开启逆时旋转门…'
    : !isHost
    ? '等待房主长按时钟加速至 15:00 收盘'
    : playerCount < 2
    ? '至少需要 2 名玩家才可启动收盘落锁'
    : holding
    ? '顺时针加速推进至 15:00 收盘…'
    : '长按时钟表盘 · 顺时针加速至 15:00 收盘开局';

  return (
    <div className={`lobby-closing-console ${holding ? 'is-accelerating' : ''} ${sealed ? 'is-sealed' : ''}`}>
      {/* Left: Interactive Clock-Lock Mechanism */}
      <div className="lcc-clock-zone">
        <button
          type="button"
          className={`lcc-clock-trigger ${canLaunch ? 'is-ready' : 'is-disabled'}`}
          disabled={!canLaunch || sealed}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture?.(e.pointerId);
            beginHold();
          }}
          onPointerUp={endHold}
          onPointerCancel={endHold}
          onPointerLeave={endHold}
          onKeyDown={(e) => {
            if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
              e.preventDefault();
              beginHold();
            }
          }}
          onKeyUp={(e) => {
            if (e.key === ' ' || e.key === 'Enter') {
              e.preventDefault();
              endHold();
            }
          }}
          aria-label="长按时钟加速至 15:00 收盘并开始游戏"
        >
          <svg viewBox="0 0 180 180" width="164" height="164" className="lcc-clock-svg">
            {/* Outer drafting hairline */}
            <circle cx="90" cy="90" r="84" className="lcc-ring-outer" />
            <circle cx="90" cy="90" r={ringRadius} className="lcc-ring-track" />

            {/* Clockwise progress arc toward 15:00 */}
            <circle
              cx="90"
              cy="90"
              r={ringRadius}
              className="lcc-ring-progress"
              strokeDasharray={ringCircumference}
              strokeDashoffset={ringOffset}
              transform="rotate(-90 90 90)"
            />

            {/* 60-minute ticks */}
            {DIAL_TICKS.map((t) => (
              <line
                key={t.i}
                x1="90"
                y1={t.isCardinal ? 19 : t.isMajor ? 21 : 23}
                x2="90"
                y2={t.isCardinal ? 29 : t.isMajor ? 27 : 26}
                className={t.isMajor ? 'lcc-tick-major' : 'lcc-tick-minor'}
                transform={`rotate(${t.angle} 90 90)`}
              />
            ))}

            {/* 12 / 3 / 6 / 9 minimalist markers (3 o'clock = 15:00 CLOSE) */}
            <text x="90" y="39" textAnchor="middle" className="lcc-num">12</text>
            <text x="143" y="93" textAnchor="middle" className="lcc-num lcc-num-close">15</text>
            <text x="90" y="148" textAnchor="middle" className="lcc-num">06</text>
            <text x="37" y="93" textAnchor="middle" className="lcc-num">09</text>

            {/* Inner turnstile bolt ring */}
            <circle cx="90" cy="90" r="46" className="lcc-bolt-ring" />

            {/* Hour hand (moves 14:00 -> 15:00) */}
            <g transform={`rotate(${hourAngle} 90 90)`}>
              <line x1="90" y1="96" x2="90" y2="54" className="lcc-hand-hour" />
            </g>

            {/* Minute hand = primary turnstile lock bolt */}
            <g transform={`rotate(${minuteAngle} 90 90)`}>
              <line x1="90" y1="106" x2="90" y2="32" className="lcc-hand-minute" />
              <polygon points="90,26 86.5,35 93.5,35" className="lcc-hand-tip" />
            </g>

            {/* Live second hand */}
            <g transform={`rotate(${secondAngle} 90 90)`}>
              <line x1="90" y1="102" x2="90" y2="28" className="lcc-hand-second" />
            </g>

            {/* Center lock spindle */}
            <circle cx="90" cy="90" r="6" className="lcc-spindle-outer" />
            <circle cx="90" cy="90" r="2.2" className="lcc-spindle-core" />
          </svg>

          <div className="lcc-hold-badge">
            {sealed ? 'LOCKED ↻' : holding ? 'FAST-FWD ↻' : canLaunch ? 'HOLD CLOCK' : 'STANDBY'}
          </div>
        </button>

        <div className="lcc-clock-readout">
          <div className="lcc-time-digital font-mono">
            <span>{hhmm}</span>
            <span className="lcc-time-sec">:{ss}</span>
          </div>
          <div className="lcc-clock-caption">{statusPrompt}</div>
        </div>
      </div>

      {/* Right: Synced Live Financial Terminal K-Line */}
      <div className="lcc-terminal-zone">
        <div className="lcc-terminal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="lcc-live-dot" />
            <span className="font-mono" style={{ fontSize: 11, letterSpacing: '0.12em', color: 'var(--text-primary)' }}>
              FREEPORT INDEX · 1M INTRADAY
            </span>
            <span className="badge badge-amber" style={{ fontSize: 9.5 }}>
              {sealed ? '15:00 CLOSED' : holding ? 'ACCELERATING ↻' : 'PRE-CLOSE LIVE'}
            </span>
          </div>
          <div className="font-mono" style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
            <span style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)' }}>
              {latestCandle.close.toFixed(2)}
            </span>
            <span
              style={{
                fontSize: 11,
                color: isUp ? 'var(--emerald-bright)' : 'var(--magenta-bright)'
              }}
            >
              {isUp ? '+' : ''}
              {changePct.toFixed(2)}%
            </span>
          </div>
        </div>

        <svg viewBox={`0 0 ${chartW} ${chartH}`} className="lcc-chart-svg" preserveAspectRatio="none">
          {/* Subtle horizontal price grid */}
          {[96, 100, 104].map((p) => {
            const y = yOf(p);
            return (
              <g key={p}>
                <line x1={padL} y1={y} x2={chartW - padR} y2={y} className="lcc-grid-line" />
                <text x={chartW - padR + 6} y={y + 3} className="lcc-axis-text">
                  {p.toFixed(0)}
                </text>
              </g>
            );
          })}

          {/* Vertical time guides: 13:00, 13:30, 14:00 (live start), 14:30, 15:00 CLOSE */}
          {[
            { idx: 0, label: '13:00', kind: 'normal' },
            { idx: 30, label: '13:30', kind: 'normal' },
            { idx: 60, label: '14:00', kind: 'anchor' },
            { idx: 90, label: '14:30', kind: 'normal' },
            { idx: 119, label: '15:00 CLOSE', kind: 'close' }
          ].map((g) => {
            const x = xOf(g.idx);
            return (
              <g key={g.idx}>
                <line
                  x1={x}
                  y1={padT}
                  x2={x}
                  y2={chartH - padB}
                  className={g.kind === 'close' ? 'lcc-close-line' : 'lcc-grid-line'}
                  opacity={g.kind === 'anchor' ? 0.65 : undefined}
                />
                <text
                  x={x}
                  y={chartH - 6}
                  textAnchor={g.kind === 'close' ? 'end' : g.idx === 0 ? 'start' : 'middle'}
                  className={g.kind === 'close' ? 'lcc-axis-close' : 'lcc-axis-text'}
                >
                  {g.label}
                </text>
              </g>
            );
          })}

          {/* Candlesticks */}
          {visibleCandles.map((c, idx) => {
            const cx = xOf(c.minute);
            const up = c.close >= c.open;
            const yHigh = yOf(c.high);
            const yLow = yOf(c.low);
            const yTop = yOf(Math.max(c.open, c.close));
            const yBot = yOf(Math.min(c.open, c.close));
            const bodyH = Math.max(1.5, yBot - yTop);
            const isLatest = idx === visibleCandles.length - 1;
            const isHistory = c.minute < PRE_HISTORY_MINUTES;
            const color = up ? 'var(--emerald-bright)' : 'var(--magenta-bright)';

            return (
              <g key={c.minute} opacity={isLatest ? 1 : isHistory ? 0.64 : 0.92}>
                <line x1={cx} y1={yHigh} x2={cx} y2={yLow} stroke={color} strokeWidth="0.9" />
                <rect
                  x={cx - 1.5}
                  y={yTop}
                  width={3.0}
                  height={bodyH}
                  fill={up ? 'rgba(52, 211, 153, 0.78)' : 'rgba(244, 63, 94, 0.82)'}
                  stroke={color}
                  strokeWidth="0.5"
                />
              </g>
            );
          })}

          {/* Current live price tracker line */}
          <line
            x1={padL}
            y1={yOf(latestCandle.close)}
            x2={chartW - padR}
            y2={yOf(latestCandle.close)}
            className="lcc-price-cursor"
          />
          <rect
            x={chartW - padR + 2}
            y={yOf(latestCandle.close) - 7}
            width={42}
            height={14}
            rx={2}
            fill={isUp ? 'rgba(16, 185, 129, 0.22)' : 'rgba(244, 63, 94, 0.24)'}
            stroke={isUp ? 'var(--emerald-bright)' : 'var(--magenta-bright)'}
            strokeWidth="0.8"
          />
          <text
            x={chartW - padR + 23}
            y={yOf(latestCandle.close) + 3}
            textAnchor="middle"
            className="lcc-price-tag"
          >
            {latestCandle.close.toFixed(1)}
          </text>
        </svg>

        <div className="lcc-terminal-footer font-mono">
          <span>SESSION: 13:00–14:00 HISTORY · 14:00 → 15:00 LIVE (CW)</span>
          <span>
            {sealed
              ? 'CLOSING BELL SEALED · PREPARING CCW INVERSION'
              : `FINAL HOUR ${completedLiveMinutes}/60 MIN`}
          </span>
        </div>
      </div>
    </div>
  );
};
