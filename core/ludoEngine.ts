// core/ludoEngine.ts - Street Ludo rules, pure and testable in Node.
//
// The board is the classic 15 x 15 cross. Each colour has four tokens. A token's progress is:
//   -1        in its yard
//   0..50     on the shared track, counted from its own start square
//   51..55    in its own home column
//   56        home (finished)
// The four start squares are 13 squares apart, so square `(START[colour] + progress) % 52` is where a
// token on the track sits. Classic rules: a 6 brings a token out and earns another roll, three 6s in
// a row end the go, landing on a lone opponent sends it back to its yard, and you need the exact
// number to get home.

export type Colour = 'red' | 'green' | 'yellow' | 'blue';
export const COLOURS: Colour[] = ['red', 'green', 'yellow', 'blue']; // clockwise round the board
export const START: Record<Colour, number> = { red: 0, green: 13, yellow: 26, blue: 39 };
export const TRACK = 52;
export const LAST_TRACK = 50;   // last square before the home column
export const HOME = 56;         // finished
export const YARD = -1;
export const TOKENS = 4;

export type Difficulty = 'easy' | 'medium' | 'hard';

export interface LudoRules {
  safeSquares: boolean;   // start squares and stars can't be captured on
  bonusRolls: boolean;    // a capture, or a token reaching home, earns another roll
  blockades: boolean;     // two tokens of one colour on a square can't be captured or passed
}

export const DEFAULT_RULES: LudoRules = { safeSquares: true, bonusRolls: true, blockades: false };

export interface LudoPlayer {
  colour: Colour;
  name: string;
  isBot: boolean;
  tokens: number[];
}

export interface LudoMove {
  token: number;
  from: number;
  to: number;
  captures: { player: number; token: number }[];
}

export interface LudoState {
  players: LudoPlayer[];
  current: number;
  dice: number | null;       // the roll waiting to be used (phase 'move'), or the last roll
  sixes: number;             // 6s rolled in a row this go
  phase: 'roll' | 'move' | 'over';
  winner: number | null;
  rules: LudoRules;
  difficulty: Difficulty;
  message: string;
  lastMove: (LudoMove & { player: number }) | null;
}

/** Star squares, eight on from each start. With the start squares, these are the safe squares. */
export const STARS = COLOURS.map(c => (START[c] + 8) % TRACK);
const SAFE = new Set([...COLOURS.map(c => START[c]), ...STARS]);
export const isSafeSquare = (square: number): boolean => SAFE.has(square);

/** The shared-track square of a token, or null when it is in its yard, home column or home. */
export const trackSquare = (colour: Colour, progress: number): number | null =>
  progress >= 0 && progress <= LAST_TRACK ? (START[colour] + progress) % TRACK : null;

/** Which colours sit at the table for 2, 3 or 4 players. Two players face each other. */
export const coloursFor = (count: number): Colour[] =>
  count === 2 ? ['red', 'yellow'] : count === 3 ? ['red', 'green', 'yellow'] : [...COLOURS];

export interface Seat { name: string; isBot: boolean }

export const newGame = (seats: Seat[], difficulty: Difficulty = 'medium', rules: LudoRules = DEFAULT_RULES): LudoState => {
  const colours = coloursFor(seats.length);
  return {
    players: seats.map((s, i) => ({ colour: colours[i], name: s.name, isBot: s.isBot, tokens: [YARD, YARD, YARD, YARD] })),
    current: 0,
    dice: null,
    sixes: 0,
    phase: 'roll',
    winner: null,
    rules: { ...rules },
    difficulty,
    message: `${seats[0].name} to roll`,
    lastMove: null,
  };
};

const shown = (p: LudoPlayer) => (p.name === 'You' ? 'You' : p.name);

// Tokens of other players on a track square, as { player, token } pairs.
const occupants = (state: LudoState, square: number, except: number) => {
  const found: { player: number; token: number }[] = [];
  state.players.forEach((p, pi) => {
    if (pi === except) return;
    p.tokens.forEach((t, ti) => { if (trackSquare(p.colour, t) === square) found.push({ player: pi, token: ti }); });
  });
  return found;
};

// Squares where some colour has two or more tokens (a blockade), other than `except`'s own.
const blockadeSquares = (state: LudoState, except: number): Set<number> => {
  const out = new Set<number>();
  state.players.forEach((p, pi) => {
    if (pi === except) return;
    const counts = new Map<number, number>();
    p.tokens.forEach(t => {
      const sq = trackSquare(p.colour, t);
      if (sq !== null) counts.set(sq, (counts.get(sq) ?? 0) + 1);
    });
    counts.forEach((n, sq) => { if (n >= 2) out.add(sq); });
  });
  return out;
};

/** Every move the current player can make with `roll`. */
export const legalMoves = (state: LudoState, roll: number = state.dice ?? 0): LudoMove[] => {
  if (state.phase === 'over' || roll < 1 || roll > 6) return [];
  const pi = state.current;
  const player = state.players[pi];
  const blocks = state.rules.blockades ? blockadeSquares(state, pi) : new Set<number>();
  const moves: LudoMove[] = [];
  const seen = new Set<string>();

  player.tokens.forEach((from, token) => {
    let to: number;
    if (from === YARD) {
      if (roll !== 6) return;
      to = 0;
    } else {
      if (from === HOME) return;
      to = from + roll;
      if (to > HOME) return; // the exact number is needed to get home
    }
    // A blockade can't be passed or landed on.
    if (blocks.size) {
      const start = from === YARD ? 0 : from + 1;
      for (let s = start; s <= Math.min(to, LAST_TRACK); s++) {
        const sq = trackSquare(player.colour, s);
        if (sq !== null && blocks.has(sq)) return;
      }
    }
    const sq = trackSquare(player.colour, to);
    let captures: LudoMove['captures'] = [];
    if (sq !== null && !(state.rules.safeSquares && isSafeSquare(sq))) {
      captures = occupants(state, sq, pi);
    }
    // Tokens in the same place are interchangeable: offer one move per starting point.
    const key = `${from}`;
    if (seen.has(key)) return;
    seen.add(key);
    moves.push({ token, from, to, captures });
  });
  return moves;
};

const nextPlayer = (state: LudoState) => {
  state.current = (state.current + 1) % state.players.length;
  state.sixes = 0;
  state.phase = 'roll';
};

const clone = (s: LudoState): LudoState => ({
  ...s,
  rules: { ...s.rules },
  players: s.players.map(p => ({ ...p, tokens: [...p.tokens] })),
  lastMove: s.lastMove ? { ...s.lastMove, captures: [...s.lastMove.captures] } : null,
});

/** Roll the die (pass the value so tests and replays are exact). */
export const roll = (current: LudoState, value: number): LudoState => {
  if (current.phase !== 'roll' || value < 1 || value > 6) return current;
  const state = clone(current);
  const player = state.players[state.current];
  state.dice = value;
  state.sixes = value === 6 ? state.sixes + 1 : 0;

  if (state.sixes === 3) {
    state.message = `${shown(player)} rolled three 6s in a row — go over!`;
    nextPlayer(state);
    return state;
  }
  if (legalMoves(state, value).length === 0) {
    if (value === 6) {
      state.message = `${shown(player)} rolled a 6 but can't move — roll again`;
      state.phase = 'roll';
    } else {
      state.message = player.tokens.every(t => t === YARD || t === HOME)
        ? `${shown(player)} rolled ${value} — need a 6 to come out`
        : `${shown(player)} rolled ${value} — no move`;
      nextPlayer(state);
    }
    return state;
  }
  state.phase = 'move';
  state.message = `${shown(player)} rolled ${value}`;
  return state;
};

/** Move the current player's token by the die. */
export const move = (current: LudoState, token: number): LudoState => {
  if (current.phase !== 'move' || current.dice === null) return current;
  const legal = legalMoves(current).find(m => m.from === current.players[current.current].tokens[token]);
  if (!legal) return current;
  const state = clone(current);
  const pi = state.current;
  const player = state.players[pi];
  const roll = state.dice!;
  const m: LudoMove = { ...legal, token };

  player.tokens[token] = m.to;
  for (const c of m.captures) state.players[c.player].tokens[c.token] = YARD;
  state.lastMove = { ...m, player: pi };

  const victims = [...new Set(m.captures.map(c => state.players[c.player].name))];
  const reachedHome = m.to === HOME;
  if (player.tokens.every(t => t === HOME)) {
    state.phase = 'over';
    state.winner = pi;
    state.message = player.name === 'You' ? 'You win! 🎉' : `${player.name} wins! 🎉`;
    return state;
  }

  const bonus = roll === 6 || (state.rules.bonusRolls && (m.captures.length > 0 || reachedHome));
  state.message = m.captures.length
    ? `💥 ${shown(player)} sent ${victims.join(' and ')} back to the yard!`
    : reachedHome
      ? `🏠 ${shown(player)} got a token home!`
      : m.from === YARD
        ? `${shown(player)} brought a token out`
        : `${shown(player)} moved ${roll}`;
  if (bonus) {
    state.phase = 'roll';
    state.message += /[!.]$/.test(state.message) ? ' Roll again!' : '. Roll again!';
  } else {
    nextPlayer(state);
  }
  return state;
};

// --- Bots ---

// How many opponent tokens could land on `square` next turn (one roll of 1-6 from behind it).
const threatsTo = (state: LudoState, square: number, me: number): number => {
  if (state.rules.safeSquares && isSafeSquare(square)) return 0;
  let n = 0;
  state.players.forEach((p, pi) => {
    if (pi === me) return;
    p.tokens.forEach(t => {
      if (t === YARD) {
        if (START[p.colour] === square) n++; // a 6 brings it out right here
        return;
      }
      const sq = trackSquare(p.colour, t);
      if (sq === null) return;
      const gap = (square - sq + TRACK) % TRACK;
      // It can only reach `square` if that is still on its own track (not past its home turn).
      if (gap >= 1 && gap <= 6 && t + gap <= LAST_TRACK) n++;
    });
  });
  return n;
};

/** The token a bot moves with the current roll (null when there is no move). */
export const botMove = (state: LudoState, rng: () => number = Math.random): number | null => {
  const moves = legalMoves(state);
  if (moves.length === 0) return null;
  if (state.difficulty === 'easy' || moves.length === 1) {
    return moves[Math.floor(rng() * moves.length)].token;
  }
  const me = state.current;
  const colour = state.players[me].colour;
  const hard = state.difficulty === 'hard';

  const score = (m: LudoMove): number => {
    let s = 0;
    const toSq = trackSquare(colour, m.to);
    const fromSq = trackSquare(colour, m.from);
    if (m.captures.length) {
      // Sending back a token that had travelled far hurts its owner more.
      s += 60 + m.captures.reduce((t, c) => t + Math.max(0, state.players[c.player].tokens[c.token]), 0) * (hard ? 0.8 : 0.3);
    }
    if (m.to === HOME) s += 50;
    if (m.from === YARD) s += 40;
    if (m.from <= LAST_TRACK && m.to > LAST_TRACK) s += 30; // into the home column: safe from now on
    if (toSq !== null && state.rules.safeSquares && isSafeSquare(toSq)) s += 15;
    if (hard) {
      if (fromSq !== null) s += threatsTo(state, fromSq, me) * 18; // running away from danger
      if (toSq !== null) s -= threatsTo(state, toSq, me) * 22;     // walking into danger
      s += m.to * 0.25;                                            // push the leader on
    } else {
      s += m.to * 0.15;
    }
    return s + rng() * 2; // a little variety between equal moves
  };

  return moves.reduce((best, m) => (score(m) > score(best) ? m : best)).token;
};

export const rollDie = (rng: () => number = Math.random): number => 1 + Math.floor(rng() * 6);

// --- Board geometry: [row, col] on the 15 x 15 grid ---

const segment = (from: [number, number], to: [number, number]): [number, number][] => {
  const out: [number, number][] = [];
  const dr = Math.sign(to[0] - from[0]);
  const dc = Math.sign(to[1] - from[1]);
  let [r, c] = from;
  out.push([r, c]);
  while (r !== to[0] || c !== to[1]) { r += dr; c += dc; out.push([r, c]); }
  return out;
};

/** The 52 track squares, from Red's start, clockwise. */
export const TRACK_CELLS: [number, number][] = [
  ...segment([6, 1], [6, 5]),
  ...segment([5, 6], [0, 6]),
  [0, 7],
  ...segment([0, 8], [5, 8]),
  ...segment([6, 9], [6, 14]),
  [7, 14],
  ...segment([8, 14], [8, 9]),
  ...segment([9, 8], [14, 8]),
  [14, 7],
  ...segment([14, 6], [9, 6]),
  ...segment([8, 5], [8, 0]),
  [7, 0],
  [6, 0],
];

/** Each colour's five home-column squares, from the track inwards. */
export const HOME_COLUMN: Record<Colour, [number, number][]> = {
  red: segment([7, 1], [7, 5]),
  green: segment([1, 7], [5, 7]),
  yellow: segment([7, 13], [7, 9]),
  blue: segment([13, 7], [9, 7]),
};

/** Where a token is drawn: its square, or its yard spot / home spot (fractional cells). */
export const tokenCell = (colour: Colour, progress: number, token: number): [number, number] => {
  if (progress === YARD) {
    const base: Record<Colour, [number, number]> = { red: [0, 0], green: [0, 9], yellow: [9, 9], blue: [9, 0] };
    const [r, c] = base[colour];
    const spot = [[1.75, 1.75], [1.75, 3.25], [3.25, 1.75], [3.25, 3.25]][token];
    return [r + spot[0], c + spot[1]];
  }
  if (progress === HOME) {
    const home: Record<Colour, [number, number]> = { red: [7, 6.25], green: [6.25, 7], yellow: [7, 7.75], blue: [7.75, 7] };
    return home[colour];
  }
  if (progress > LAST_TRACK) return HOME_COLUMN[colour][progress - LAST_TRACK - 1];
  return TRACK_CELLS[(START[colour] + progress) % TRACK];
};

/** The cells a token passes through, square by square, for the move animation. */
export const movePath = (colour: Colour, token: number, from: number, to: number): [number, number][] => {
  if (from === YARD) return [tokenCell(colour, 0, token)];
  const cells: [number, number][] = [];
  for (let p = from + 1; p <= to; p++) cells.push(tokenCell(colour, p, token));
  return cells;
};
