// ludo-app/LudoBoard.tsx - The 15 x 15 Ludo board drawn in SVG: a wooden frame, glossy pawns that hop
// square by square, bounce when they can move, and bursts when a token is captured or gets home.
import React from 'react';
import {
  Colour, COLOURS, HOME, HOME_COLUMN, LudoState, START, STARS, TRACK_CELLS, tokenCell, YARD,
} from '../core/ludoEngine';

export const COLOUR_HEX: Record<Colour, string> = {
  red: '#e11d48',
  green: '#16a34a',
  yellow: '#eab308',
  blue: '#2563eb',
};
export const COLOUR_LIGHT: Record<Colour, string> = {
  red: '#fb7185',
  green: '#4ade80',
  yellow: '#fde047',
  blue: '#60a5fa',
};
export const COLOUR_DARK: Record<Colour, string> = {
  red: '#9f1239',
  green: '#166534',
  yellow: '#a16207',
  blue: '#1e40af',
};
export const COLOUR_NAME: Record<Colour, string> = { red: 'Red', green: 'Green', yellow: 'Yellow', blue: 'Blue' };

const YARD_ORIGIN: Record<Colour, [number, number]> = { red: [0, 0], green: [0, 9], yellow: [9, 9], blue: [9, 0] };
// Each start arrow points the way that colour sets off round the board.
const ARROW_TURN: Record<Colour, number> = { red: 0, green: 90, yellow: 180, blue: 270 };
const NESTS = [[1.75, 1.75], [1.75, 3.25], [3.25, 1.75], [3.25, 3.25]];

export interface MovingToken { player: number; token: number; cell: [number, number] }
export interface BoardEffect { id: number; cell: [number, number]; kind: 'capture' | 'home' }

interface Props {
  state: LudoState;
  movable?: Set<number>;           // tokens of the current player that can move now
  moving?: MovingToken | null;     // a token part-way through its hop
  effects?: BoardEffect[];
  onToken?: (token: number) => void;
  decorative?: boolean;            // menu art: no ring round the current yard, no labels
}

const LudoBoard: React.FC<Props> = ({ state, movable = new Set(), moving = null, effects = [], onToken, decorative }) => {
  const seated = new Set(state.players.map(p => p.colour));
  const current = state.players[state.current];
  const safe = state.rules.safeSquares;
  const isMovingSpot = (player: number, token: number) => !!moving && moving.player === player && moving.token === token;

  // Where each token is drawn, and how many share each spot (so stacked tokens fan out).
  const spots: { key: string; player: number; token: number; colour: Colour; cell: [number, number]; progress: number }[] = [];
  state.players.forEach((p, pi) => p.tokens.forEach((t, ti) => {
    const cell = isMovingSpot(pi, ti) ? moving!.cell : tokenCell(p.colour, t, ti);
    spots.push({ key: `${p.colour}-${ti}`, player: pi, token: ti, colour: p.colour, cell, progress: t });
  }));
  const byCell = new Map<string, typeof spots>();
  for (const s of spots) {
    const k = s.cell.join();
    byCell.set(k, [...(byCell.get(k) ?? []), s]);
  }

  return (
    <svg viewBox="-0.55 -0.55 16.1 16.1" className="w-full h-full select-none block" role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : 'Ludo board'} aria-hidden={decorative || undefined}>
      <defs>
        <linearGradient id="ludo-wood" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#9a5b2e" />
          <stop offset="0.45" stopColor="#7a4220" />
          <stop offset="1" stopColor="#4a2510" />
        </linearGradient>
        <linearGradient id="ludo-surface" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fffdf7" />
          <stop offset="1" stopColor="#f4efe3" />
        </linearGradient>
        {COLOURS.map(c => (
          <React.Fragment key={c}>
            <linearGradient id={`yard-${c}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor={COLOUR_LIGHT[c]} />
              <stop offset="0.55" stopColor={COLOUR_HEX[c]} />
              <stop offset="1" stopColor={COLOUR_DARK[c]} />
            </linearGradient>
            <radialGradient id={`tok-${c}`} cx="0.38" cy="0.32" r="0.75">
              <stop offset="0" stopColor="#ffffff" stopOpacity="0.95" />
              <stop offset="0.18" stopColor={COLOUR_LIGHT[c]} />
              <stop offset="0.7" stopColor={COLOUR_HEX[c]} />
              <stop offset="1" stopColor={COLOUR_DARK[c]} />
            </radialGradient>
          </React.Fragment>
        ))}
        <radialGradient id="ludo-gold" cx="0.4" cy="0.35" r="0.7">
          <stop offset="0" stopColor="#fef9c3" />
          <stop offset="0.6" stopColor="#fbbf24" />
          <stop offset="1" stopColor="#b45309" />
        </radialGradient>
        <filter id="ludo-shadow" x="-60%" y="-60%" width="220%" height="220%">
          <feDropShadow dx="0" dy="0.09" stdDeviation="0.07" floodColor="#000" floodOpacity="0.5" />
        </filter>
        <filter id="ludo-soft" x="-10%" y="-10%" width="120%" height="120%">
          <feDropShadow dx="0" dy="0.05" stdDeviation="0.08" floodColor="#000" floodOpacity="0.25" />
        </filter>
      </defs>

      {/* Wooden frame and board surface */}
      <rect x="-0.55" y="-0.55" width="16.1" height="16.1" rx="0.75" fill="url(#ludo-wood)" />
      <rect x="-0.32" y="-0.32" width="15.64" height="15.64" rx="0.55" fill="none" stroke="#d6a25c" strokeWidth="0.06" opacity="0.7" />
      <rect x="0" y="0" width="15" height="15" rx="0.3" fill="url(#ludo-surface)" />

      {/* Yards */}
      {COLOURS.map(c => {
        const [r, col] = YARD_ORIGIN[c];
        const on = seated.has(c);
        return (
          <g key={c} opacity={on ? 1 : 0.32}>
            <rect x={col + 0.08} y={r + 0.08} width="5.84" height="5.84" rx="0.45" fill={`url(#yard-${c})`} />
            <rect x={col + 0.85} y={r + 0.85} width="4.3" height="4.3" rx="0.55" fill="#fffdf7" filter="url(#ludo-soft)" />
            {NESTS.map(([dr, dc], i) => (
              <g key={i}>
                <circle cx={col + dc + 0.5} cy={r + dr + 0.5} r="0.52" fill={COLOUR_HEX[c]} opacity="0.16" />
                <circle cx={col + dc + 0.5} cy={r + dr + 0.5} r="0.52" fill="none" stroke={COLOUR_HEX[c]} strokeWidth="0.05" opacity="0.45" />
              </g>
            ))}
          </g>
        );
      })}

      {/* Track */}
      {TRACK_CELLS.map(([r, c], i) => {
        const startOf = COLOURS.find(col => START[col] === i);
        const star = safe && STARS.includes(i);
        return (
          <g key={`t${i}`}>
            <rect x={c + 0.03} y={r + 0.03} width="0.94" height="0.94" rx="0.12"
              fill={startOf ? COLOUR_HEX[startOf] : star ? '#fff4d6' : '#ffffff'} stroke="#e2d9c6" strokeWidth="0.03" />
            {startOf && (
              <text x={c + 0.5} y={r + 0.7} textAnchor="middle" fontSize="0.55" fill="#fff" aria-hidden="true"
                transform={`rotate(${ARROW_TURN[startOf]} ${c + 0.5} ${r + 0.5})`}>▶</text>
            )}
            {star && <text x={c + 0.5} y={r + 0.71} textAnchor="middle" fontSize="0.66" fill="#f59e0b" aria-hidden="true">★</text>}
          </g>
        );
      })}
      {COLOURS.map(c => HOME_COLUMN[c].map(([r, col], i) => (
        <rect key={`h${c}${i}`} x={col + 0.03} y={r + 0.03} width="0.94" height="0.94" rx="0.12"
          fill={`url(#yard-${c})`} opacity={seated.has(c) ? 1 : 0.35} />
      )))}

      {/* Centre: four triangles pointing home, and a gold medallion */}
      <polygon points="6,6 7.5,7.5 6,9" fill="url(#yard-red)" />
      <polygon points="6,6 9,6 7.5,7.5" fill="url(#yard-green)" />
      <polygon points="9,6 9,9 7.5,7.5" fill="url(#yard-yellow)" />
      <polygon points="6,9 9,9 7.5,7.5" fill="url(#yard-blue)" />
      <circle cx="7.5" cy="7.5" r="0.5" fill="url(#ludo-gold)" stroke="#fff" strokeWidth="0.06" filter="url(#ludo-soft)" />
      <text x="7.5" y="7.71" textAnchor="middle" fontSize="0.55" fill="#7c2d12" aria-hidden="true">★</text>

      {/* Whose go it is: a glowing ring round their yard */}
      {!decorative && state.phase !== 'over' && (() => {
        const [r, c] = YARD_ORIGIN[current.colour];
        return <rect className="ludo-glow" x={c + 0.08} y={r + 0.08} width="5.84" height="5.84" rx="0.45" fill="none" stroke="#fde047" strokeWidth="0.16" />;
      })()}

      {/* Tokens (a moving token is drawn last, so it passes over the others) */}
      {[...byCell.values()]
        .sort((a, b) => Number(a.some(s => isMovingSpot(s.player, s.token))) - Number(b.some(s => isMovingSpot(s.player, s.token))))
        .flatMap(group => group.map((s, i) => {
          const n = group.length;
          const angle = (i / n) * Math.PI * 2 - Math.PI / 2;
          const fan = n > 1 ? 0.2 : 0;
          const cx = s.cell[1] + 0.5 + Math.cos(angle) * fan;
          const cy = s.cell[0] + 0.5 + Math.sin(angle) * fan;
          const scale = n > 2 ? 0.68 : n > 1 ? 0.8 : 1;
          const hopping = isMovingSpot(s.player, s.token);
          const canMove = !decorative && s.player === state.current && movable.has(s.token) && !moving;
          const label = `${COLOUR_NAME[s.colour]} token ${s.token + 1}${s.progress === YARD ? ', in the yard' : s.progress === HOME ? ', home' : ''}`;
          return (
            <g
              key={s.key}
              style={{ transform: `translate(${cx}px, ${cy}px)`, transition: 'transform 0.14s ease-out', cursor: canMove ? 'pointer' : 'default' }}
              onClick={canMove && onToken ? () => onToken(s.token) : undefined}
              role={canMove ? 'button' : undefined}
              aria-label={decorative ? undefined : canMove ? `Move ${label}` : label}
              tabIndex={canMove ? 0 : undefined}
              onKeyDown={canMove && onToken ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onToken(s.token); } } : undefined}
            >
              {canMove && (
                <circle r={0.52 * scale} fill="none" stroke="#fde047" strokeWidth="0.09">
                  <animate attributeName="r" values={`${0.44 * scale};${0.6 * scale};${0.44 * scale}`} dur="0.9s" repeatCount="indefinite" />
                  <animate attributeName="opacity" values="1;0.35;1" dur="0.9s" repeatCount="indefinite" />
                </circle>
              )}
              {canMove && <circle r="0.62" fill="transparent" />}
              <g key={hopping ? s.cell.join() : 'still'} className={hopping ? 'ludo-hop' : canMove ? 'ludo-bob' : undefined}>
                <g transform={`scale(${scale})`}>
                  <ellipse cx="0" cy="0.3" rx="0.33" ry="0.11" fill="#000" opacity="0.3" />
                  <circle r="0.4" cy="0.04" fill={COLOUR_DARK[s.colour]} />
                  <circle r="0.36" cy="-0.02" fill={`url(#tok-${s.colour})`} stroke="#fff" strokeWidth="0.06" filter="url(#ludo-shadow)" />
                  <circle r="0.17" cy="-0.02" fill="none" stroke="#fff" strokeWidth="0.05" opacity="0.75" />
                  <ellipse cx="-0.11" cy="-0.16" rx="0.1" ry="0.06" fill="#fff" opacity="0.7" />
                </g>
              </g>
            </g>
          );
        }))}

      {/* Capture and home bursts */}
      {effects.map(e => (
        <g key={e.id} style={{ transform: `translate(${e.cell[1] + 0.5}px, ${e.cell[0] + 0.5}px)` }} pointerEvents="none">
          <circle className="ludo-burst" r="0.5" fill="none" stroke={e.kind === 'capture' ? '#f43f5e' : '#fbbf24'} strokeWidth="0.12" />
          <text className="ludo-float" y="0.2" textAnchor="middle" fontSize="0.8">{e.kind === 'capture' ? '💥' : '⭐'}</text>
        </g>
      ))}
    </svg>
  );
};

export default LudoBoard;
