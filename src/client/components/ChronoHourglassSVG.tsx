import React, { useId } from 'react';

export type HourglassSvgMode = 'pincer' | 'inverted' | 'forward' | 'brass';

interface ChronoHourglassSVGProps {
  mode?: HourglassSvgMode;
  size?: number;
  disturbance?: number;
  variant?: 'ornate' | 'crest';
  interactive?: boolean;
}

const OUTER_TICKS = Array.from({ length: 36 }, (_, i) => ({
  i,
  angle: i * 10,
  isCardinal: i % 9 === 0,
  isMajor: i % 3 === 0
}));

export const ChronoHourglassSVG: React.FC<ChronoHourglassSVGProps> = ({
  mode = 'pincer',
  size = 120,
  disturbance = 0.2,
  variant = 'ornate',
  interactive = false
}) => {
  const uid = useId().replace(/:/g, '');
  const isCompact = size <= 60;
  const clampedDist = Math.max(0, Math.min(1, disturbance));
  const flowDuration = `${Math.max(0.65, 1.55 - clampedDist * 0.72).toFixed(2)}s`;

  // Palette per temporal mode
  const primary =
    mode === 'inverted'
      ? '#38bdf8'
      : mode === 'forward'
      ? '#f43f5e'
      : mode === 'brass'
      ? '#e9bf78'
      : '#38bdf8';

  const secondary =
    mode === 'inverted'
      ? '#7dd3fc'
      : mode === 'forward'
      ? '#fda4af'
      : mode === 'brass'
      ? '#d4a259'
      : '#f43f5e';

  const topSandColor = mode === 'pincer' ? '#38bdf8' : primary;
  const botSandColor = mode === 'pincer' ? '#f43f5e' : primary;
  const metalHighlight = mode === 'brass' ? '#f3d69c' : '#e2e8f0';
  const metalBase = mode === 'brass' ? '#b88940' : '#94a3b8';

  const wrapperClass = [
    'chrono-hg-wrap',
    `chrono-hg-${mode}`,
    variant === 'crest' ? 'chrono-hg-crest' : 'chrono-hg-ornate',
    interactive ? 'chrono-hg-interactive' : ''
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      className={wrapperClass}
      style={{
        width: size,
        height: size,
        ['--hg-flow-dur' as string]: flowDuration
      } as React.CSSProperties}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 160 160"
        width={size}
        height={size}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="chrono-hg-svg"
      >
        <defs>
          {/* Ambient radial aura behind hourglass */}
          <radialGradient id={`${uid}-aura`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={primary} stopOpacity="0.22" />
            <stop offset="55%" stopColor={secondary} stopOpacity="0.08" />
            <stop offset="100%" stopColor="#06090e" stopOpacity="0" />
          </radialGradient>

          {/* Glass bulb sheen */}
          <linearGradient id={`${uid}-glass`} x1="48" y1="36" x2="112" y2="124" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.14" />
            <stop offset="45%" stopColor="#94a3b8" stopOpacity="0.03" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0.11" />
          </linearGradient>

          {/* Metallic frame cap gradient */}
          <linearGradient id={`${uid}-metal`} x1="42" y1="0" x2="118" y2="0" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={metalBase} stopOpacity="0.55" />
            <stop offset="30%" stopColor={metalHighlight} stopOpacity="0.95" />
            <stop offset="52%" stopColor="#d4a259" stopOpacity="0.92" />
            <stop offset="75%" stopColor={metalHighlight} stopOpacity="0.92" />
            <stop offset="100%" stopColor={metalBase} stopOpacity="0.55" />
          </linearGradient>

          {/* Top sand fill gradient */}
          <linearGradient id={`${uid}-top-sand`} x1="80" y1="42" x2="80" y2="79" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={topSandColor} stopOpacity="0.28" />
            <stop offset="65%" stopColor={topSandColor} stopOpacity="0.72" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0.9" />
          </linearGradient>

          {/* Bottom sand fill gradient */}
          <linearGradient id={`${uid}-bot-sand`} x1="80" y1="81" x2="80" y2="120" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.88" />
            <stop offset="35%" stopColor={botSandColor} stopOpacity="0.76" />
            <stop offset="100%" stopColor={botSandColor} stopOpacity="0.32" />
          </linearGradient>

          {/* Clip paths for upper & lower glass chambers */}
          <clipPath id={`${uid}-top-bulb`}>
            <path d="M 55 40 C 55 58, 70 70, 78.2 78.5 L 81.8 78.5 C 90 70, 105 58, 105 40 Z" />
          </clipPath>
          <clipPath id={`${uid}-bot-bulb`}>
            <path d="M 78.2 81.5 C 70 90, 55 102, 55 120 L 105 120 C 105 102, 90 90, 81.8 81.5 Z" />
          </clipPath>
        </defs>

        {/* Soft core glow */}
        <circle cx="80" cy="80" r="68" fill={`url(#${uid}-aura)`} />

        {/* Outer Astrolabe / Chronometer Precision Rings */}
        <g className="hg-ring-outer-spin">
          <circle
            cx="80"
            cy="80"
            r="74"
            stroke="rgba(212, 162, 89, 0.32)"
            strokeWidth={isCompact ? 1.3 : 1}
            strokeDasharray="3 5"
          />
          {/* Dual chamber arcs */}
          <path
            d="M 80 6 A 74 74 0 0 1 80 154"
            stroke={secondary}
            strokeWidth={isCompact ? 1.6 : 1.2}
            strokeOpacity="0.55"
            strokeDasharray="18 8 4 8"
          />
          <path
            d="M 80 154 A 74 74 0 0 1 80 6"
            stroke={primary}
            strokeWidth={isCompact ? 1.6 : 1.2}
            strokeOpacity="0.65"
            strokeDasharray="18 8 4 8"
          />
        </g>

        {/* Inner Fine Dial & Graduation Ticks (hidden only if very small crest) */}
        {!isCompact && (
          <g className="hg-ring-inner-spin">
            <circle cx="80" cy="80" r="64" stroke="rgba(203, 213, 225, 0.22)" strokeWidth="0.9" />
            {OUTER_TICKS.map((t) => (
              <line
                key={t.i}
                x1="80"
                y1={t.isCardinal ? 12 : t.isMajor ? 14.5 : 16}
                x2="80"
                y2={t.isCardinal ? 20 : t.isMajor ? 18.5 : 17.8}
                stroke={t.isCardinal ? '#e9bf78' : 'rgba(203, 213, 225, 0.45)'}
                strokeWidth={t.isCardinal ? 1.3 : 0.8}
                transform={`rotate(${t.angle} 80 80)`}
              />
            ))}
          </g>
        )}

        {/* 4-Point Compass Crosshair Finials */}
        <g opacity={isCompact ? 0.65 : 0.85}>
          <polygon points="80,2 77.5,8 82.5,8" fill="#e9bf78" />
          <polygon points="80,158 77.5,152 82.5,152" fill="#e9bf78" />
          <line x1="3" y1="80" x2="11" y2="80" stroke={primary} strokeWidth="1.2" />
          <line x1="149" y1="80" x2="157" y2="80" stroke={secondary} strokeWidth="1.2" />
        </g>

        {/* Main Ornate Hourglass Vessel */}
        <g className="hg-vessel">
          {/* Side Structural Pillars with mid-waist collars */}
          <line x1="48" y1="36" x2="48" y2="124" stroke={`url(#${uid}-metal)`} strokeWidth={isCompact ? 2.2 : 1.7} />
          <line x1="112" y1="36" x2="112" y2="124" stroke={`url(#${uid}-metal)`} strokeWidth={isCompact ? 2.2 : 1.7} />
          {/* Pillar filigree rings */}
          <rect x="45.5" y="77.5" width="5" height="5" rx="1" fill="#0b1018" stroke="#e9bf78" strokeWidth="1.1" />
          <rect x="109.5" y="77.5" width="5" height="5" rx="1" fill="#0b1018" stroke="#e9bf78" strokeWidth="1.1" />
          {/* Horizontal waist stabilizer bridge */}
          <line x1="51" y1="80" x2="73" y2="80" stroke="rgba(212, 162, 89, 0.35)" strokeWidth="0.9" strokeDasharray="2 2" />
          <line x1="87" y1="80" x2="109" y2="80" stroke="rgba(212, 162, 89, 0.35)" strokeWidth="0.9" strokeDasharray="2 2" />

          {/* Upper & Lower Glass Chambers Background */}
          <path
            d="M 55 40 C 55 58, 70 70, 78.2 78.5 L 81.8 78.5 C 90 70, 105 58, 105 40 Z"
            fill={`url(#${uid}-glass)`}
          />
          <path
            d="M 78.2 81.5 C 70 90, 55 102, 55 120 L 105 120 C 105 102, 90 90, 81.8 81.5 Z"
            fill={`url(#${uid}-glass)`}
          />

          {/* Top Sand Mound */}
          <g clipPath={`url(#${uid}-top-bulb)`}>
            {mode === 'inverted' ? (
              /* Inverted: sand accumulating at the top ceiling against gravity */
              <path
                d="M 52 40 L 108 40 L 108 59 Q 80 65 52 59 Z"
                fill={`url(#${uid}-top-sand)`}
                className="hg-sand-breathe"
              />
            ) : mode === 'forward' ? (
              /* Forward: draining funnel at top */
              <path
                d="M 52 55 Q 80 62 108 55 L 108 80 L 52 80 Z"
                fill={`url(#${uid}-top-sand)`}
                className="hg-sand-breathe"
              />
            ) : (
              /* Pincer / Brass: balanced geometric cone */
              <path
                d="M 52 52 Q 80 58 108 52 L 108 80 L 52 80 Z"
                fill={`url(#${uid}-top-sand)`}
                className="hg-sand-breathe"
              />
            )}
          </g>

          {/* Bottom Sand Mound */}
          <g clipPath={`url(#${uid}-bot-bulb)`}>
            {mode === 'inverted' ? (
              /* Inverted: lifting off from bottom floor */
              <path
                d="M 52 108 Q 80 96 108 108 L 108 122 L 52 122 Z"
                fill={`url(#${uid}-bot-sand)`}
                className="hg-sand-breathe"
              />
            ) : (
              /* Forward / Pincer / Brass: settled pyramid mound at bottom */
              <path
                d="M 52 122 L 52 107 Q 80 91 108 107 L 108 122 Z"
                fill={`url(#${uid}-bot-sand)`}
                className="hg-sand-breathe"
              />
            )}
          </g>

          {/* Anti-Gravity / Forward / Dual-Pincer Sand Streams */}
          {mode === 'inverted' && (
            <g className="hg-stream-up">
              <line x1="80" y1="106" x2="80" y2="54" stroke="#7dd3fc" strokeWidth="1.5" strokeDasharray="3 4" />
              <circle cx="80" cy="96" r="1.7" fill="#e0f2fe" className="hg-grain-up-1" />
              <circle cx="78.5" cy="84" r="1.3" fill="#38bdf8" className="hg-grain-up-2" />
              <circle cx="81.5" cy="70" r="1.5" fill="#bae6fd" className="hg-grain-up-3" />
            </g>
          )}

          {mode === 'forward' && (
            <g className="hg-stream-down">
              <line x1="80" y1="58" x2="80" y2="104" stroke="#fda4af" strokeWidth="1.5" strokeDasharray="3 4" />
              <circle cx="80" cy="68" r="1.6" fill="#ffe4e6" className="hg-grain-dn-1" />
              <circle cx="81.2" cy="82" r="1.3" fill="#f43f5e" className="hg-grain-dn-2" />
              <circle cx="78.8" cy="94" r="1.5" fill="#fda4af" className="hg-grain-dn-3" />
            </g>
          )}

          {mode === 'pincer' && (
            /* Twin counter-flowing streams: Blue rising on left, Red falling on right */
            <g>
              <g className="hg-stream-up">
                <line x1="78.3" y1="104" x2="78.3" y2="56" stroke="#38bdf8" strokeWidth="1.25" strokeDasharray="2.5 4.5" />
                <circle cx="78.3" cy="92" r="1.4" fill="#bae6fd" className="hg-grain-up-1" />
                <circle cx="77.2" cy="72" r="1.1" fill="#38bdf8" className="hg-grain-up-2" />
              </g>
              <g className="hg-stream-down">
                <line x1="81.7" y1="56" x2="81.7" y2="104" stroke="#f43f5e" strokeWidth="1.25" strokeDasharray="2.5 4.5" />
                <circle cx="81.7" cy="68" r="1.4" fill="#fecdd3" className="hg-grain-dn-1" />
                <circle cx="82.8" cy="88" r="1.1" fill="#f43f5e" className="hg-grain-dn-2" />
              </g>
            </g>
          )}

          {mode === 'brass' && (
            /* Frozen archival golden singularity at the waist */
            <g>
              <line x1="80" y1="62" x2="80" y2="98" stroke="rgba(233, 191, 120, 0.45)" strokeWidth="1" strokeDasharray="2 3" />
              <circle cx="80" cy="80" r="2.6" fill="#f3d69c" />
            </g>
          )}

          {/* Crisp Glass Outline & Specular Rim Highlights */}
          <path
            d="M 55 40 C 55 58, 70 70, 78.2 78.5 L 78.2 81.5 C 70 90, 55 102, 55 120"
            stroke="rgba(226, 232, 240, 0.72)"
            strokeWidth={isCompact ? 1.8 : 1.35}
            strokeLinecap="round"
          />
          <path
            d="M 105 40 C 105 58, 90 70, 81.8 78.5 L 81.8 81.5 C 90 90, 105 102, 105 120"
            stroke="rgba(226, 232, 240, 0.72)"
            strokeWidth={isCompact ? 1.8 : 1.35}
            strokeLinecap="round"
          />
          {/* Specular glass reflection streaks */}
          <path d="M 61 45 C 62 56, 68 64, 74 71" stroke="rgba(255, 255, 255, 0.36)" strokeWidth="1.1" strokeLinecap="round" />
          <path d="M 99 115 C 98 104, 92 96, 86 89" stroke="rgba(255, 255, 255, 0.28)" strokeWidth="1.1" strokeLinecap="round" />

          {/* Waist Aperture Jewel Ring */}
          <ellipse cx="80" cy="80" rx="5.5" ry="2.2" fill="none" stroke="#e9bf78" strokeWidth="1.1" />

          {/* Ornate Top & Bottom Stepped Metallic Caps */}
          <rect x="42" y="31" width="76" height="5" rx="1.2" fill="#0d131d" stroke={`url(#${uid}-metal)`} strokeWidth="1.4" />
          <rect x="46" y="36" width="68" height="3.5" rx="0.8" fill={`url(#${uid}-metal)`} opacity="0.88" />
          <rect x="46" y="120.5" width="68" height="3.5" rx="0.8" fill={`url(#${uid}-metal)`} opacity="0.88" />
          <rect x="42" y="124" width="76" height="5" rx="1.2" fill="#0d131d" stroke={`url(#${uid}-metal)`} strokeWidth="1.4" />

          {/* Top & Bottom Decorative Brass Finials */}
          <circle cx="48" cy="33.5" r="1.6" fill="#e9bf78" />
          <circle cx="112" cy="33.5" r="1.6" fill="#e9bf78" />
          <circle cx="48" cy="126.5" r="1.6" fill="#e9bf78" />
          <circle cx="112" cy="126.5" r="1.6" fill="#e9bf78" />
        </g>
      </svg>
    </div>
  );
};
