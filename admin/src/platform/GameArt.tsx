import type { GameArt as ArtKind } from './registry';

/** Lightweight inline-SVG cover art for games that don't have photography yet. */
export function GameArt({ kind, accent }: { kind: ArtKind; accent: string }) {
  const body = {
    car: (<><path d="M30 120 L55 90 Q70 74 100 72 L170 72 Q200 74 218 96 L246 112 Q256 118 256 130 L256 142 L30 142 Z" fill={accent} /><path d="M82 90 L112 76 L168 76 L196 94 Z" fill="#0b1b33" opacity=".85" /><circle cx="76" cy="142" r="20" fill="#0f172a" /><circle cx="76" cy="142" r="9" fill="#94a3b8" /><circle cx="212" cy="142" r="20" fill="#0f172a" /><circle cx="212" cy="142" r="9" fill="#94a3b8" /></>),
    bus: (<><rect x="26" y="62" width="230" height="84" rx="14" fill={accent} /><rect x="40" y="74" width="40" height="32" rx="4" fill="#0b1b33" opacity=".85" /><rect x="90" y="74" width="40" height="32" rx="4" fill="#0b1b33" opacity=".85" /><rect x="140" y="74" width="40" height="32" rx="4" fill="#0b1b33" opacity=".85" /><rect x="190" y="74" width="54" height="50" rx="4" fill="#0b1b33" opacity=".85" /><circle cx="76" cy="148" r="18" fill="#0f172a" /><circle cx="210" cy="148" r="18" fill="#0f172a" /></>),
    truck: (<><rect x="24" y="64" width="150" height="78" rx="6" fill="#e2e8f0" /><path d="M178 84 L228 84 L256 112 L256 142 L178 142 Z" fill={accent} /><path d="M190 92 L222 92 L242 112 L190 112 Z" fill="#0b1b33" opacity=".85" /><circle cx="64" cy="148" r="18" fill="#0f172a" /><circle cx="118" cy="148" r="18" fill="#0f172a" /><circle cx="214" cy="148" r="18" fill="#0f172a" /></>),
    plane: (<><path d="M20 110 L120 96 L212 40 L232 44 L190 100 L254 104 L262 116 L190 124 L232 176 L212 178 L120 134 L20 122 Z" fill="#f1f5f9" /><path d="M120 96 L212 40 L232 44 L190 100 Z" fill={accent} /></>),
  } as const;
  return (
    <svg viewBox="0 0 280 190" className="gh-art" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
      <defs>
        <linearGradient id={`g-${kind}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#7cc3ff" /><stop offset="1" stopColor="#dff1ff" />
        </linearGradient>
      </defs>
      <rect width="280" height="190" fill={`url(#g-${kind})`} />
      {kind !== 'plane' && <rect y="146" width="280" height="44" fill="#334155" />}
      {kind !== 'plane' && <rect y="164" width="280" height="3" fill="#fbbf24" opacity=".7" />}
      {kind === 'plane' && <><ellipse cx="60" cy="40" rx="40" ry="12" fill="#fff" opacity=".8" /><ellipse cx="220" cy="150" rx="50" ry="14" fill="#fff" opacity=".7" /></>}
      {body[kind as keyof typeof body]}
    </svg>
  );
}
