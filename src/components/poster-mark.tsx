/**
 * Bounty Radar brand mark in direction C dress: a torn cream poster sheet,
 * taped at the top, stacked B / R poster type, flame tongues eating its
 * bottom edge. Flat poster colours, no gradient, no generic flame icon.
 */
export function PosterMark({ size = 40 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      role="img"
      aria-label="Bounty Radar"
      className="shrink-0"
    >
      {/* Torn poster sheet */}
      <path
        d="M7 5 L57 3 L59 52 L55 59 L10 58 L5 54 Z"
        fill="#f0e6d2"
        stroke="#17130f"
        strokeWidth="2.5"
      />
      {/* Tape */}
      <rect
        x="21"
        y="0"
        width="22"
        height="8"
        fill="rgba(238,220,170,0.85)"
        stroke="rgba(90,70,40,0.5)"
        strokeDasharray="2 2"
        transform="rotate(-4 32 4)"
      />
      {/* Stacked poster type */}
      <text
        x="13"
        y="27"
        fontFamily="'Archivo Black','Arial Black',Impact,sans-serif"
        fontSize="21"
        fill="#17130f"
      >
        B
      </text>
      <text
        x="29"
        y="45"
        fontFamily="'Archivo Black','Arial Black',Impact,sans-serif"
        fontSize="21"
        fill="#d92b1f"
      >
        R
      </text>
      {/* Flames eating the bottom edge */}
      <path
        d="M5 64 L9 50 L14 60 L19 46 L25 59 L31 48 L37 60 L43 47 L49 59 L54 50 L59 64 Z"
        fill="#e64b12"
      />
      <path
        d="M10 64 L15 55 L20 62 L26 53 L32 61 L38 54 L44 62 L50 55 L55 64 Z"
        fill="#ff9d1c"
      />
      <path d="M18 64 L23 58 L29 63 L35 57 L41 63 L46 58 L50 64 Z" fill="#ffe08a" />
    </svg>
  );
}
