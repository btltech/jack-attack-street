// ludo-app/LudoBoard.tsx - The 15 x 15 Ludo board drawn in SVG, with tokens that hop square by square.
import React from 'react';
import {
  Colour, COLOURS, HOME_COLUMN, LudoState, START, STARS, TRACK_CELLS, tokenCell, YARD, HOME,
} from '../core/ludoEngine';

export const COLOUR_HEX: Record<Colour, string> = {
  red: '#e11d48',
  green: '#16a34a',
  yellow: '#eab308',
  blue: '#2563eb',
};
const COLOUR_DARK: Record<Colour, string> = {
  red: '#9f1239',
  green: '#166534',
  yellow: '#a16207',
  blue: '#1e40af',
};
export const COLOUR_NAME: Record<Colour, string> = { red: 'Red', green: 'Green', yellow: 'Yellow', blue: 'Blue' };

// Each start arrow points the way that colour sets off round the board.
const ARROW_TURN: Record<Colour, number> = { red: 0, green: 90, yellow: 180, blue: 270 };
const YARD_ORIGIN: Record<Colour, [number, number]> = { red: [0, 0], green: [0, 9], yellow: [9, 9], blue: [9, 0] };

export interface MovingToken { player: number; token: number; cell: [number, number] }

interface Props {
  state: LudoState;
  movable: Set<number>;            // tokens of the current player that can move now
  moving: MovingToken | null;      // a token part-way through its hop
  onToken: (token: number) => void;
  safeSquares: boolean;
}

const Star: React.FC<{ r: number; c: number }> = ({ r, c }) => (
  <text x={c + 0.5} y={r + 0.68} textAnchor="middle" fontSize="0.62" fill="#94a3b8" aria-hidden="true">★</text>
);

const LudoBoard: React.FC<Props> = ({ state, movable, moving, onToken, safeSquares }) => {
  const seated = new Set(state.players.map(p => p.colour));
  const current = state.players[state.current];

  // Where each token is drawn, and how many share each spot (so stacked tokens can fan out).
  const spots: { key: string; player: number; token: number; colour: Colour; cell: [number, number]; progress: number }[] = [];
  state.players.forEach((p, pi) => p.tokens.forEach((t, ti) => {
    const cell = moving && moving.player === pi && moving.token === ti ? moving.cell : tokenCell(p.colour, t, ti);
    spots.push({ key: `${p.colour}-${ti}`, player: pi, token: ti, colour: p.colour, cell, progress: t });
  }));
  const byCell = new Map<string, typeof spots>();
  for (const s of spots) {
    const k = s.cell.join();
    byCell.set(k, [...(byCell.get(k) ?? []), s]);
  }

  return (
    <svg viewBox="-0.15 -0.15 15.3 15.3" className="w-full h-full select-none" role="img" aria-label="Ludo board">
      <defs>
        <filter id="tok-shadow" x="-50%" y="-50%" width="200%" height="200%">
          <feDropShadow dx="0" dy="0.07" stdDeviation="0.06" floodColor="#000" floodOpacity="0.55" />
        </filter>
      </defs>
      <rect x="-0.15" y="-0.15" width="15.3" height="15.3" rx="0.45" fill="#1e1b2e" />
      <rect x="0" y="0" width="15" height="15" rx="0.3" fill="#f8fafc" />

      {/* Yards */}
      {COLOURS.map(c => {
        const [r, col] = YARD_ORIGIN[c];
        const on = seated.has(c);
        return (
          <g key={c} opacity={on ? 1 : 0.35}>
            <rect x={col} y={r} width="6" height="6" rx="0.3" fill={COLOUR_HEX[c]} />
            <rect x={col + 0.9} y={r + 0.9} width="4.2" height="4.2" rx="0.4" fill="#fff" />
            {[[1.75, 1.75], [1.75, 3.25], [3.25, 1.75], [3.25, 3.25]].map(([dr, dc], i) => (
              <circle key={i} cx={col + dc + 0.5} cy={r + dr + 0.5} r="0.5" fill={COLOUR_HEX[c]} opacity="0.22" />
            ))}
          </g>
        );
      })}

      {/* Track */}
      {TRACK_CELLS.map(([r, c], i) => {
        const startOf = COLOURS.find(col => START[col] === i);
        return (
          <g key={`t${i}`}>
            <rect x={c} y={r} width="1" height="1" fill={startOf ? COLOUR_HEX[startOf] : '#fff'} stroke="#cbd5e1" strokeWidth="0.03" />
            {startOf && (
              <text x={c + 0.5} y={r + 0.7} textAnchor="middle" fontSize="0.55" fill="#fff" aria-hidden="true"
                transform={`rotate(${ARROW_TURN[startOf]} ${c + 0.5} ${r + 0.5})`}>▶</text>
            )}
            {safeSquares && STARS.includes(i) && <Star r={r} c={c} />}
          </g>
        );
      })}
      {COLOURS.map(c => HOME_COLUMN[c].map(([r, col], i) => (
        <rect key={`h${c}${i}`} x={col} y={r} width="1" height="1" fill={COLOUR_HEX[c]} stroke="#fff" strokeWidth="0.04" opacity={seated.has(c) ? 1 : 0.4} />
      )))}

      {/* Centre: four triangles pointing home */}
      <polygon points="6,6 7.5,7.5 6,9" fill={COLOUR_HEX.red} />
      <polygon points="6,6 9,6 7.5,7.5" fill={COLOUR_HEX.green} />
      <polygon points="9,6 9,9 7.5,7.5" fill={COLOUR_HEX.yellow} />
      <polygon points="6,9 9,9 7.5,7.5" fill={COLOUR_HEX.blue} />

      {/* Tokens */}
      {[...byCell.values()].flatMap(group => group.map((s, i) => {
        const n = group.length;
        const fan = n > 1 ? 0.2 : 0;
        const angle = (i / n) * Math.PI * 2;
        const cx = s.cell[1] + 0.5 + (n > 1 ? Math.cos(angle) * fan : 0);
        const cy = s.cell[0] + 0.5 + (n > 1 ? Math.sin(angle) * fan : 0);
        const scale = n > 2 ? 0.7 : n > 1 ? 0.82 : 1;
        const canMove = s.player === state.current && movable.has(s.token) && !moving;
        const inYard = s.progress === YARD;
        const home = s.progress === HOME;
        const label = `${COLOUR_NAME[s.colour]} token ${s.token + 1}${inYard ? ', in the yard' : home ? ', home' : ''}`;
        return (
          <g
            key={s.key}
            style={{ transform: `translate(${cx}px, ${cy}px)`, transition: 'transform 0.13s ease-out', cursor: canMove ? 'pointer' : 'default' }}
            onClick={canMove ? () => onToken(s.token) : undefined}
            role={canMove ? 'button' : undefined}
            aria-label={canMove ? `Move ${label}` : label}
            tabIndex={canMove ? 0 : undefined}
            onKeyDown={canMove ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onToken(s.token); } } : undefined}
          >
            {canMove && (
              <circle r={0.5 * scale} fill="none" stroke={COLOUR_DARK[s.colour]} strokeWidth="0.08">
                <animate attributeName="r" values={`${0.42 * scale};${0.56 * scale};${0.42 * scale}`} dur="1s" repeatCount="indefinite" />
              </circle>
            )}
            {canMove && <circle r="0.6" fill="transparent" />}
            <g filter="url(#tok-shadow)" transform={`scale(${scale})`}>
              <circle r="0.38" fill={COLOUR_DARK[s.colour]} />
              <circle r="0.33" cy="-0.04" fill={COLOUR_HEX[s.colour]} stroke="#fff" strokeWidth="0.07" />
              <circle r="0.11" cy="-0.04" fill="#fff" opacity="0.85" />
            </g>
          </g>
        );
      }))}

      {/* Whose go it is: a ring round their yard */}
      {state.phase !== 'over' && (() => {
        const [r, c] = YARD_ORIGIN[current.colour];
        return <rect x={c + 0.06} y={r + 0.06} width="5.88" height="5.88" rx="0.28" fill="none" stroke="#fde047" strokeWidth="0.12" />;
      })()}
    </svg>
  );
};

export default LudoBoard;
