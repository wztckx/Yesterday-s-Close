import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { GamePhase } from '../../shared/types.js';
import { synth } from '../audio/synth.js';

export type TurnstileLockMode = 'close-cw' | 'open-ccw' | 'seal-then-open-ccw' | 'flip-cw';

interface ChronoTurnstileLockProps {
  phase: GamePhase | undefined;
}

interface LockSpec {
  id: number;
  mode: TurnstileLockMode;
  tone: 'blue' | 'red' | 'brass';
  durationMs: number;
  withBell: boolean;
  kicker: string;
  headline: string;
  subline: string;
  timeFrom: string;
  timeTo: string;
  directionLabel: string;
}

const DIAL_TICKS = Array.from({ length: 60 }, (_, i) => {
  const angle = i * 6;
  const isMajor = i % 5 === 0;
  const isCardinal = i % 15 === 0;
  return { i, angle, isMajor, isCardinal };
});

export const ChronoTurnstileLock: React.FC<ChronoTurnstileLockProps> = ({ phase }) => {
  const prevPhaseRef = useRef<GamePhase | undefined>(phase);
  const clearTimerRef = useRef<number | null>(null);
  const [active, setActive] = useState<LockSpec | null>(null);
  const [displayTime, setDisplayTime] = useState<string>('15:00');

  useEffect(() => {
    const prev = prevPhaseRef.current;
    prevPhaseRef.current = phase;
    if (!phase || prev === phase) return;

    let spec: LockSpec | null = null;

    if (phase === 'BRIEFING' && (!prev || prev === 'LOBBY')) {
      // Opening: Clock reached 15:00 -> weighty CW door close + Big Ben toll
      spec = {
        id: Date.now(),
        mode: 'close-cw',
        tone: 'brass',
        durationMs: 1680,
        withBell: true,
        kicker: '15:00 MARKET CLOSE // TURNSTILE SEALING',
        headline: 'LOCKING AIRLOCK ↻',
        subline: '顺时针合门落锁 · 隔离顺行终端进入简报气闸',
        timeFrom: '14:59',
        timeTo: '15:00',
        directionLabel: 'CW · SEAL'
      };
    } else if (phase === 'TRADING' && prev === 'BRIEFING') {
      // Mid-game: Leaving airlock into Blue Room -> mechanical wind-up CCW unlock
      spec = {
        id: Date.now(),
        mode: 'open-ccw',
        tone: 'blue',
        durationMs: 1680,
        withBell: false,
        kicker: 'TURNSTILE UNLOCK // BLUE ROOM',
        headline: '↺ INVERTING TIMELINE',
        subline: '逆时针开启旋转门 · 15:00 → 09:30 逆行交易',
        timeFrom: '15:00',
        timeTo: '09:30',
        directionLabel: 'CCW · INVERT'
      };
    } else if (phase === 'TRADING' && (!prev || prev === 'LOBBY' || prev === 'SETTLEMENT')) {
      // Opening direct entry gets Big Ben bell; next trading day uses mechanical wind-up only
      const isOpening = !prev || prev === 'LOBBY';
      spec = {
        id: Date.now(),
        mode: 'seal-then-open-ccw',
        tone: 'blue',
        durationMs: 2300,
        withBell: isOpening,
        kicker: prev === 'SETTLEMENT' ? 'NEXT TRADING DAY // TURNSTILE CYCLE' : '15:00 CLOSE // TURNSTILE CYCLE',
        headline: '↻ SEAL  →  ↺ INVERT',
        subline: '顺时针合门隔断终端 · 逆时针反向开启蓝室',
        timeFrom: '15:00',
        timeTo: '09:30',
        directionLabel: 'CW → CCW'
      };
    } else if (phase === 'SETTLEMENT' && prev === 'TRADING') {
      // Mid-game: Reverse trading ended at 09:30 -> CW wind-up sweep to forward causality
      spec = {
        id: Date.now(),
        mode: 'flip-cw',
        tone: 'red',
        durationMs: 1550,
        withBell: false,
        kicker: 'TURNSTILE FLIP // RED ROOM',
        headline: 'FORWARD CAUSALITY ↻',
        subline: '顺时针回拨归位 · 09:30 → 15:00 正向因果重构',
        timeFrom: '09:30',
        timeTo: '15:00',
        directionLabel: 'CW · FORWARD'
      };
    } else if (phase === 'GAME_OVER' && prev === 'SETTLEMENT') {
      // Closing bookend: Final archive seal + Big Ben toll
      spec = {
        id: Date.now(),
        mode: 'close-cw',
        tone: 'brass',
        durationMs: 1750,
        withBell: true,
        kicker: 'TEMPORAL PINCER COMPLETE',
        headline: 'VAULT ARCHIVE SEALED ↻',
        subline: '顺时针彻底合门落锁 · 时间线档案封存',
        timeFrom: '15:00',
        timeTo: 'CLOSE',
        directionLabel: 'CW · LOCKED'
      };
    }

    if (!spec) return;
    if (clearTimerRef.current !== null) {
      window.clearTimeout(clearTimerRef.current);
    }

    setActive(spec);
    setDisplayTime(spec.timeFrom);
    synth.playTurnstileLock(spec.mode, spec.withBell);

    const specId = spec.id;
    const flipDelay =
      spec.mode === 'seal-then-open-ccw' ? 1120 : spec.mode === 'close-cw' ? 960 : 780;
    const timeFlipTimer = window.setTimeout(() => {
      setDisplayTime(spec!.timeTo);
    }, flipDelay);

    clearTimerRef.current = window.setTimeout(() => {
      window.clearTimeout(timeFlipTimer);
      setActive((cur) => (cur?.id === specId ? null : cur));
      clearTimerRef.current = null;
    }, spec.durationMs + 60);

    return () => {
      window.clearTimeout(timeFlipTimer);
    };
  }, [phase]);

  useEffect(() => {
    return () => {
      if (clearTimerRef.current !== null) {
        window.clearTimeout(clearTimerRef.current);
      }
    };
  }, []);

  const overlayStyle = useMemo(() => {
    if (!active) return undefined;
    return {
      ['--ts-duration' as string]: `${active.durationMs}ms`
    } as React.CSSProperties;
  }, [active]);

  if (!active) return null;

  return (
    <div
      key={active.id}
      className={`chrono-lock-overlay chrono-lock-${active.tone} chrono-mode-${active.mode}`}
      style={overlayStyle}
      aria-hidden="true"
    >
      {/* Full-viewport Architectural Curved Turnstile Gate Backdrop */}
      <div className="cl-gate-backdrop">
        {/* Top & bottom curved steel guide rails */}
        <div className="cl-gate-rail cl-gate-rail-top" />
        <div className="cl-gate-rail cl-gate-rail-bottom" />

        {/* Left & right structural chamber jambs */}
        <div className="cl-gate-jamb cl-gate-jamb-left" />
        <div className="cl-gate-jamb cl-gate-jamb-right" />

        {/* Sweeping Curved Cylindrical Turnstile Door Leaf */}
        <div className="cl-curved-door">
          <div className="cl-door-panel cl-door-panel-1" />
          <div className="cl-door-panel cl-door-panel-2" />
          <div className="cl-door-panel cl-door-panel-3">
            {/* Narrow frosted viewing slit showing opposite chamber glow */}
            <div className="cl-door-viewport-slit" />
          </div>
          <div className="cl-door-panel cl-door-panel-4" />
          <div className="cl-door-panel cl-door-panel-5" />
          <div className="cl-door-leading-edge" />
        </div>
      </div>

      <div className="chrono-lock-stage">
        {/* Precision SVG Clockwork Turnstile Lock Mechanism */}
        <svg
          className="chrono-lock-svg"
          viewBox="0 0 320 320"
          width="332"
          height="332"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          {/* Outer drafting hairlines & compass axis */}
          <circle cx="160" cy="160" r="148" className="cl-ring-outer" />
          <circle cx="160" cy="160" r="134" className="cl-ring-fine" />
          <line x1="160" y1="6" x2="160" y2="22" className="cl-axis-tick" />
          <line x1="160" y1="298" x2="160" y2="314" className="cl-axis-tick" />
          <line x1="6" y1="160" x2="22" y2="160" className="cl-axis-tick" />
          <line x1="298" y1="160" x2="314" y2="160" className="cl-axis-tick" />

          {/* Subtle Red / Blue Chamber Arcs (TENET duality) */}
          <path d="M 160 32 A 128 128 0 0 1 160 288" className="cl-chamber-red" />
          <path d="M 160 288 A 128 128 0 0 1 160 32" className="cl-chamber-blue" />

          {/* 60-minute clock face dial ticks */}
          <g className="cl-ticks">
            {DIAL_TICKS.map((t) => (
              <line
                key={t.i}
                x1="160"
                y1={t.isCardinal ? 26 : t.isMajor ? 28 : 31}
                x2="160"
                y2={t.isCardinal ? 41 : t.isMajor ? 38 : 35}
                className={t.isMajor ? 'cl-tick-major' : 'cl-tick-minor'}
                transform={`rotate(${t.angle} 160 160)`}
              />
            ))}
          </g>

          {/* Trading Day Anchor Labels */}
          <text x="160" y="55" textAnchor="middle" className="cl-dial-label">
            15:00
          </text>
          <text x="160" y="274" textAnchor="middle" className="cl-dial-label">
            09:30
          </text>

          {/* Lock engagement notch at 3 o'clock (90deg) */}
          <rect x="256" y="156" width="12" height="8" rx="1" className="cl-lock-socket" />

          {/* Rotating Turnstile Door Leaves inside the dial */}
          <g className="cl-door-shutter-a">
            <path d="M 160 54 A 106 106 0 0 1 266 160 L 204 160 A 44 44 0 0 0 160 116 Z" className="cl-shutter-fill" />
            <path d="M 160 54 A 106 106 0 0 1 266 160" className="cl-shutter-edge" />
          </g>
          <g className="cl-door-shutter-b">
            <path d="M 160 266 A 106 106 0 0 1 54 160 L 116 160 A 44 44 0 0 0 160 204 Z" className="cl-shutter-fill" />
            <path d="M 160 266 A 106 106 0 0 1 54 160" className="cl-shutter-edge" />
          </g>

          {/* Inner ratchet locking ring */}
          <circle cx="160" cy="160" r="88" className="cl-ratchet-ring" />
          <circle cx="160" cy="160" r="44" className="cl-hub-ring" />

          {/* Clock-Hand Turnstile Bolt (Pointer = Door Lock) */}
          <g className="cl-bolt-rotor">
            {/* Twin bolt arms */}
            <line x1="160" y1="46" x2="160" y2="244" className="cl-bolt-shaft" />
            {/* Main precision pointer tip */}
            <polygon points="160,38 154.5,57 165.5,57" className="cl-bolt-tip" />
            {/* Locking pawl notches */}
            <rect x="153.5" y="84" width="13" height="5.5" rx="1" className="cl-bolt-pawl" />
            <rect x="155" y="226" width="10" height="4.5" rx="1" className="cl-bolt-pawl" />
            {/* Counterweight ring */}
            <circle cx="160" cy="248" r="5" className="cl-bolt-tail" />
            {/* Central spindle */}
            <circle cx="160" cy="160" r="9.5" className="cl-spindle-outer" />
            <circle cx="160" cy="160" r="3.5" className="cl-spindle-core" />
          </g>
        </svg>

        {/* Minimalist Telemetry Readout */}
        <div className="chrono-lock-readout">
          <div className="chrono-lock-kicker">{active.kicker}</div>
          <div className="chrono-lock-headline">{active.headline}</div>
          <div className="chrono-lock-meta">
            <span className="chrono-lock-time">{displayTime}</span>
            <span className="chrono-lock-sep">//</span>
            <span className="chrono-lock-dir">{active.directionLabel}</span>
          </div>
          <div className="chrono-lock-subline">{active.subline}</div>
        </div>
      </div>
    </div>
  );
};
