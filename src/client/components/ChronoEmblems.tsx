import React from 'react';
import { ChronoHourglassSVG, type HourglassSvgMode } from './ChronoHourglassSVG.js';

interface EmblemProps {
  size?: number;
}

/** Ornate Golden Astronomical Clockwork Emblem (Champion / Timeline Reaper) */
export const ClockworkReaperEmblem: React.FC<EmblemProps> = ({ size = 56 }) => (
  <svg width={size} height={size} viewBox="0 0 80 80" fill="none" style={{ flexShrink: 0 }}>
    <defs>
      <linearGradient id="goldGrad" x1="0" y1="0" x2="80" y2="80" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#fde68a" />
        <stop offset="50%" stopColor="#d4a259" />
        <stop offset="100%" stopColor="#926222" />
      </linearGradient>
      <radialGradient id="goldGlow" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="rgba(253, 230, 138, 0.35)" />
        <stop offset="100%" stopColor="rgba(212, 162, 89, 0)" />
      </radialGradient>
    </defs>
    <circle cx="40" cy="40" r="36" fill="url(#goldGlow)" />
    {/* Outer orbital ellipse */}
    <ellipse
      cx="40"
      cy="40"
      rx="35"
      ry="15"
      transform="rotate(-24 40 40)"
      stroke="url(#goldGrad)"
      strokeWidth="1.2"
      strokeOpacity="0.85"
    />
    <ellipse
      cx="40"
      cy="40"
      rx="33"
      ry="13"
      transform="rotate(28 40 40)"
      stroke="#fde68a"
      strokeWidth="0.8"
      strokeDasharray="3 3"
      strokeOpacity="0.6"
    />
    {/* Clock Bezel */}
    <circle cx="40" cy="40" r="22" fill="#090c12" stroke="url(#goldGrad)" strokeWidth="2.4" />
    <circle cx="40" cy="40" r="18" stroke="rgba(253, 230, 138, 0.45)" strokeWidth="0.9" />
    {/* Crown top */}
    <rect x="36" y="13" width="8" height="4.5" rx="1" fill="url(#goldGrad)" />
    <circle cx="40" cy="11" r="2.2" stroke="#fde68a" strokeWidth="1.2" />
    {/* 12 Hour Ticks */}
    {Array.from({ length: 12 }).map((_, i) => {
      const a = (i * 30 * Math.PI) / 180;
      const r1 = i % 3 === 0 ? 13.5 : 15.2;
      const r2 = 17.5;
      return (
        <line
          key={i}
          x1={40 + Math.sin(a) * r1}
          y1={40 - Math.cos(a) * r1}
          x2={40 + Math.sin(a) * r2}
          y2={40 - Math.cos(a) * r2}
          stroke="#fde68a"
          strokeWidth={i % 3 === 0 ? 1.8 : 1}
        />
      );
    })}
    {/* Clock Hands */}
    <line x1="40" y1="40" x2="40" y2="27" stroke="#fef3c7" strokeWidth="2" strokeLinecap="round" />
    <line x1="40" y1="40" x2="50" y2="44" stroke="#d4a259" strokeWidth="1.7" strokeLinecap="round" />
    <circle cx="40" cy="40" r="2.6" fill="#fde68a" />
  </svg>
);

/** Shattered Luminous Crimson Hourglass Emblem (Paradox Casualty) */
export const ShatteredHourglassEmblem: React.FC<EmblemProps> = ({ size = 56 }) => (
  <svg width={size} height={size} viewBox="0 0 80 80" fill="none" style={{ flexShrink: 0 }}>
    <defs>
      <linearGradient id="crimsonGrad" x1="15" y1="10" x2="65" y2="70" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#fda4af" />
        <stop offset="50%" stopColor="#f43f5e" />
        <stop offset="100%" stopColor="#881337" />
      </linearGradient>
      <radialGradient id="crimsonGlow" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="rgba(244, 63, 94, 0.35)" />
        <stop offset="100%" stopColor="rgba(244, 63, 94, 0)" />
      </radialGradient>
    </defs>
    <circle cx="40" cy="40" r="36" fill="url(#crimsonGlow)" />
    {/* Top & Bottom Caps */}
    <rect x="22" y="13" width="36" height="4" rx="1" fill="url(#crimsonGrad)" />
    <rect x="22" y="63" width="36" height="4" rx="1" fill="url(#crimsonGrad)" />
    {/* Glass Bulbs */}
    <path
      d="M26 17 C26 30, 37 36, 38.5 40 C37 44, 26 50, 26 63 L54 63 C54 50, 43 44, 41.5 40 C43 36, 54 30, 54 17 Z"
      fill="rgba(244, 63, 94, 0.14)"
      stroke="url(#crimsonGrad)"
      strokeWidth="1.8"
    />
    {/* Inverted Glowing Sand */}
    <path d="M31 24 L49 24 C47 31, 41 35, 40 37 C39 35, 33 31, 31 24 Z" fill="rgba(251, 113, 133, 0.7)" />
    <path d="M31 61 L49 61 C47 55, 42 51, 40 48 C38 51, 33 55, 31 61 Z" fill="rgba(244, 63, 94, 0.85)" />
    <line x1="40" y1="38" x2="40" y2="52" stroke="#fda4af" strokeWidth="1.4" strokeDasharray="2 2" />
    {/* Shattered Shards */}
    <polygon points="18,32 23,28 21,36" fill="#fb7185" opacity="0.85" />
    <polygon points="58,27 65,24 61,32" fill="#fda4af" opacity="0.75" />
    <polygon points="56,48 63,52 57,55" fill="#f43f5e" opacity="0.85" />
    <polygon points="16,49 22,46 20,53" fill="#fda4af" opacity="0.65" />
  </svg>
);

/** Holographic Ice-Blue Orbital Eye Emblem (Contrarian Oracle) */
export const ContrarianOracleEmblem: React.FC<EmblemProps> = ({ size = 56 }) => (
  <svg width={size} height={size} viewBox="0 0 80 80" fill="none" style={{ flexShrink: 0 }}>
    <defs>
      <linearGradient id="iceGrad" x1="10" y1="10" x2="70" y2="70" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#bae6fd" />
        <stop offset="50%" stopColor="#38bdf8" />
        <stop offset="100%" stopColor="#0369a1" />
      </linearGradient>
      <radialGradient id="iceGlow" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="rgba(56, 189, 248, 0.36)" />
        <stop offset="100%" stopColor="rgba(56, 189, 248, 0)" />
      </radialGradient>
    </defs>
    <circle cx="40" cy="40" r="36" fill="url(#iceGlow)" />
    {/* Orbital Atom Rings */}
    <ellipse cx="40" cy="40" rx="34" ry="14" transform="rotate(-18 40 40)" stroke="url(#iceGrad)" strokeWidth="1.2" />
    <ellipse cx="40" cy="40" rx="34" ry="14" transform="rotate(18 40 40)" stroke="#7dd3fc" strokeWidth="1" strokeOpacity="0.65" />
    {/* Eye Almond Contour */}
    <path
      d="M14 40 C22 25, 58 25, 66 40 C58 55, 22 55, 14 40 Z"
      fill="rgba(14, 116, 144, 0.25)"
      stroke="url(#iceGrad)"
      strokeWidth="2"
    />
    {/* Iris & Singularity Pupil */}
    <circle cx="40" cy="40" r="10.5" fill="#07121e" stroke="#7dd3fc" strokeWidth="1.8" />
    <circle cx="40" cy="40" r="5" fill="#bae6fd" />
    <circle cx="40" cy="40" r="2.2" fill="#0369a1" />
    {/* Orbital Nodes */}
    <circle cx="14" cy="40" r="2.2" fill="#bae6fd" />
    <circle cx="66" cy="40" r="2.2" fill="#bae6fd" />
  </svg>
);

/** Top Centerpiece Ornament: Twin Blue/Red Time-Flow Arcs + Three.js 3D Hourglass Crest */
export const DossierHeaderCrest: React.FC<{
  title: string;
  subtitleZh: string;
  kicker?: string;
  hourglassMode?: HourglassSvgMode;
}> = ({ title, subtitleZh, kicker, hourglassMode = 'pincer' }) => (
  <div className="dossier-crest">
    {/* Left Curved Time-Forward Blue Arc (Left -> Right into Turnstile) */}
    <div className="crest-wing crest-wing-blue">
      <svg viewBox="0 0 240 44" fill="none" className="crest-arc-svg">
        <path
          d="M12 32 C85 8, 170 8, 228 28"
          stroke="url(#arcBlue)"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <polygon points="234,30 221,22 223,32" fill="#7dd3fc" />
        <defs>
          <linearGradient id="arcBlue" x1="12" y1="32" x2="228" y2="28" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="rgba(56, 189, 248, 0.08)" />
            <stop offset="65%" stopColor="#38bdf8" />
            <stop offset="100%" stopColor="#bae6fd" />
          </linearGradient>
        </defs>
      </svg>
      <span className="crest-wing-label text-cyan">TIME-FORWARD // 正向时间流 ►</span>
    </div>

    {/* Center Three.js 3D Astronomical Clock & Flowing Hourglass + Serif Title */}
    <div className="crest-center">
      <div className="crest-hourglass-badge">
        <ChronoHourglassSVG mode={hourglassMode} size={76} variant="crest" interactive />
      </div>
      {kicker && <div className="crest-kicker">{kicker}</div>}
      <h1 className="dossier-title">{title}</h1>
      <div className="dossier-subtitle">{subtitleZh}</div>
    </div>

    {/* Right Curved Time-Reverse Red Arc (Right -> Left into Turnstile) */}
    <div className="crest-wing crest-wing-red">
      <svg viewBox="0 0 240 44" fill="none" className="crest-arc-svg">
        <path
          d="M228 32 C155 8, 70 8, 12 28"
          stroke="url(#arcRed)"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <polygon points="6,30 19,22 17,32" fill="#fda4af" />
        <defs>
          <linearGradient id="arcRed" x1="228" y1="32" x2="12" y2="28" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="rgba(244, 63, 94, 0.08)" />
            <stop offset="65%" stopColor="#f43f5e" />
            <stop offset="100%" stopColor="#fda4af" />
          </linearGradient>
        </defs>
      </svg>
      <span className="crest-wing-label text-magenta">◄ TIME-REVERSE // 逆向时间流</span>
    </div>
  </div>
);
