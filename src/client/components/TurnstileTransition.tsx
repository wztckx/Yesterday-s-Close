import React, { useEffect, useRef, useState } from 'react';
import type { GamePhase } from '../../shared/types.js';

interface TurnstileTransitionProps {
  phase: GamePhase | undefined;
}

interface TransitionSpec {
  id: number;
  tone: 'blue' | 'red' | 'brass';
  kicker: string;
  headline: string;
  subline: string;
}

export const TurnstileTransition: React.FC<TurnstileTransitionProps> = ({ phase }) => {
  const prevPhaseRef = useRef<GamePhase | undefined>(phase);
  const [active, setActive] = useState<TransitionSpec | null>(null);

  useEffect(() => {
    const prev = prevPhaseRef.current;
    prevPhaseRef.current = phase;
    if (!phase || prev === phase) return;

    let spec: TransitionSpec | null = null;
    if (phase === 'TRADING' && (prev === 'BRIEFING' || prev === 'LOBBY' || prev === 'SETTLEMENT')) {
      spec = {
        id: Date.now(),
        tone: 'blue',
        kicker: 'TURNSTILE ENGAGED // BLUE ROOM',
        headline: '◄ INVERTING TIMELINE',
        subline: '15:00 → 09:30 REVERSE ENTROPY ACTIVE'
      };
    } else if (phase === 'SETTLEMENT' && prev === 'TRADING') {
      spec = {
        id: Date.now(),
        tone: 'red',
        kicker: 'TURNSTILE ENGAGED // RED ROOM',
        headline: 'FORWARD CAUSALITY ►',
        subline: '09:30 → 15:00 RECONSTRUCTING MARKET IMPACT'
      };
    } else if (phase === 'GAME_OVER' && prev === 'SETTLEMENT') {
      spec = {
        id: Date.now(),
        tone: 'brass',
        kicker: 'TEMPORAL PINCER COMPLETE',
        headline: 'TIMELINE CLOSED',
        subline: 'COMPILING FREEPORT FINAL DOSSIER'
      };
    }

    if (!spec) return;
    setActive(spec);
    const timer = window.setTimeout(() => {
      setActive((cur) => (cur?.id === spec?.id ? null : cur));
    }, 900);
    return () => window.clearTimeout(timer);
  }, [phase]);

  if (!active) return null;

  return (
    <div className={`turnstile-overlay turnstile-${active.tone}`} aria-hidden="true">
      <div className="turnstile-ring" />
      <div className="turnstile-beam" />
      <div className="turnstile-banner">
        <div className="turnstile-kicker">{active.kicker}</div>
        <div className="turnstile-headline">{active.headline}</div>
        <div className="turnstile-subline">{active.subline}</div>
      </div>
    </div>
  );
};
