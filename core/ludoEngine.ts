// core/ludoEngine.ts - Street Ludo rules, pure and testable in Node.
//
// The board is the classic 15 x 15 cross. Each colour has four tokens. A token's progress is:
//   -1        in its yard
//   0..50     on the shared track, counted from its own start square
//   51..55    in its own home column
//   56        home (finished)
// The four start squares are 13 squares apart, so square `(START[colour] + progress) % 52` is where a
// token on the track sits.
//
// Street Ludo is played with two dice by default. Each die is used on its own: both on one token, or
// one each on two tokens. A 6 on either die brings a token out, and a double 6 earns another roll.
// With one die (a house rule) it is the classic game: a 6 brings a token out and earns another roll.
// Either way, three of those roll-again throws in a row end the go, landing on a lone opponent sends it
// back to its yard, and you need the exact number to get home.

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
  twoDice: boolean;       // roll two dice (street style) or one (classic)
  safeSquares: boolean;   // start squares and stars can't be captured on
  bonusRolls: boolean;    // a capture, or a token reaching home, earns another roll
  blockades: boolean;     // two tokens of one colour on a square can't be captured or passed
}

export const DEFAULT_RULES: LudoRules = { twoDice: true, safeSquares: true, bonusRolls: true, blockades: false };

export interface LudoPlayer {
  colour: Colour;
  name: string;
  isBot: boolean;
  tokens: number[];
}

export interface LudoMove {
  token: number;
  die: number;               // the die value this move uses
  from: number;
  to: number;
  captures: { player: number; token: number }[];
}

export interface LudoState {
  players: LudoPlayer[];
  current: number;
  rolled: number[];          // the last throw, for showing on the dice
  dice: number[];            // dice from that throw not used yet (phase 'move')
  sixes: number;             // roll-again throws in a row this go
  bonus: boolean;            // another roll has been earned this throw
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

export const diceCount = (rules: LudoRules): number => (rules.twoDice ? 2 : 1);

export interface Seat { name: string; isBot: boolean }

export const newGame = (seats: Seat[], difficulty: Difficulty = 'medium', rules: LudoRules = DEFAULT_RULES): LudoState => {
  const colours = coloursFor(seats.length);
  return {
    players: seats.map((s, i) => ({ colour: colours[i], name: s.name, isBot: s.isBot, tokens: [YARD, YARD, YARD, YARD] })),
    current: 0,
    rolled: [],
    dice: [],
    sixes: 0,
    bonus: false,
    phase: 'roll',
    winner: null,
    rules: { ...DEFAULT_RULES, ...rules },
    difficulty,
    message: `${seats[0].name === 'You' ? 'Your' : `${seats[0].name}'s`} go — roll the dice`,
    lastMove: null,
  };
};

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

/** Every move the current player can make with one die. */
const movesForDie = (state: LudoState, die: number): LudoMove[] => {
  if (state.phase === 'over' || die < 1 || die > 6) return [];
  const pi = state.current;
  const player = state.players[pi];
  const blocks = state.rules.blockades ? blockadeSquares(state, pi) : new Set<number>();
  const moves: LudoMove[] = [];
  const seen = new Set<number>();

  player.tokens.forEach((from, token) => {
    let to: number;
    if (from === YARD) {
      if (die !== 6) return;
      to = 0;
    } else {
      if (from === HOME) return;
      to = from + die;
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
    const captures = sq !== null && !(state.rules.safeSquares && isSafeSquare(sq)) ? occupants(state, sq, pi) : [];
    // Tokens in the same place are interchangeable: offer one move per starting point.
    if (seen.has(from)) return;
    seen.add(from);
    moves.push({ token, die, from, to, captures });
  });
  return moves;
};

/** Every move the current player can make: with `die` if given, otherwise with any unused die. */
export const legalMoves = (state: LudoState, die?: number): LudoMove[] => {
  if (die !== undefined) return movesForDie(state, die);
  return [...new Set(state.dice)].flatMap(d => movesForDie(state, d));
};

const nextPlayer = (state: LudoState) => {
  state.current = (state.current + 1) % state.players.length;
  state.sixes = 0;
  state.bonus = false;
  state.dice = [];
  state.phase = 'roll';
};

const clone = (s: LudoState): LudoState => ({
  ...s,
  rules: { ...s.rules },
  rolled: [...s.rolled],
  dice: [...s.dice],
  players: s.players.map(p => ({ ...p, tokens: [...p.tokens] })),
  lastMove: s.lastMove ? { ...s.lastMove, captures: [...s.lastMove.captures] } : null,
});

const who = (p: LudoPlayer) => p.name;
const showRoll = (values: number[]) => values.join(' + ');

/** Throw the dice (pass the values so tests and replays are exact). */
export const roll = (current: LudoState, values: number[]): LudoState => {
  if (current.phase !== 'roll' || values.length !== diceCount(current.rules) || values.some(v => v < 1 || v > 6 || !Number.isInteger(v))) return current;
  const state = clone(current);
  const player = state.players[state.current];
  state.rolled = [...values];
  state.dice = [...values];
  const jackpot = values.every(v => v === 6); // a 6 (one die) or a double 6 (two dice)
  state.sixes = jackpot ? state.sixes + 1 : 0;
  state.bonus = jackpot;
  state.lastMove = null;
  const jackpotName = values.length === 2 ? 'double 6s' : '6s';

  if (state.sixes === 3) {
    state.message = `${who(player)} rolled three ${jackpotName} in a row — go over!`;
    nextPlayer(state);
    return state;
  }
  if (legalMoves(state).length === 0) {
    state.dice = [];
    if (jackpot) {
      state.message = `${who(player)} rolled ${showRoll(values)} but can't move — roll again`;
      state.phase = 'roll';
    } else {
      state.message = player.tokens.every(t => t === YARD || t === HOME)
        ? `${who(player)} rolled ${showRoll(values)} — need a 6 to come out`
        : `${who(player)} rolled ${showRoll(values)} — no move`;
      nextPlayer(state);
    }
    return state;
  }
  state.phase = 'move';
  state.message = `${who(player)} rolled ${showRoll(values)}${jackpot ? ' — roll again after!' : ''}`;
  return state;
};

/** Move the current player's token with one unused die (the first one that works if not given). */
export const move = (current: LudoState, token: number, die?: number): LudoState => {
  if (current.phase !== 'move') return current;
  const from = current.players[current.current].tokens[token];
  const options = legalMoves(current).filter(m => m.from === from && (die === undefined || m.die === die));
  if (!options.length) return current;
  const state = clone(current);
  const pi = state.current;
  const player = state.players[pi];
  const m: LudoMove = { ...options[0], token };

  player.tokens[token] = m.to;
  for (const c of m.captures) state.players[c.player].tokens[c.token] = YARD;
  state.lastMove = { ...m, player: pi };
  state.dice.splice(state.dice.indexOf(m.die), 1);

  if (player.tokens.every(t => t === HOME)) {
    state.phase = 'over';
    state.winner = pi;
    state.dice = [];
    state.message = player.name === 'You' ? 'You win! 🎉' : `${player.name} wins! 🎉`;
    return state;
  }

  const reachedHome = m.to === HOME;
  if (state.rules.bonusRolls && (m.captures.length > 0 || reachedHome)) state.bonus = true;
  const victims = [...new Set(m.captures.map(c => state.players[c.player].name))];
  let msg = m.captures.length
    ? `💥 ${who(player)} sent ${victims.join(' and ')} back to the yard!`
    : reachedHome
      ? `🏠 ${who(player)} got a token home!`
      : m.from === YARD
        ? `${who(player)} brought a token out.`
        : `${who(player)} moved ${m.die}.`;

  if (state.dice.length && legalMoves(state).length) {
    state.phase = 'move';
    state.message = `${msg} Now use the ${state.dice[0]}.`;
    return state;
  }
  if (state.dice.length) msg += ` The ${state.dice[0]} can't be used.`;
  if (state.bonus) {
    state.phase = 'roll';
    state.dice = [];
    state.message = `${msg} Roll again!`;
  } else {
    state.message = msg;
    nextPlayer(state);
  }
  return state;
};

// --- Bots ---

// How many opponent tokens could land on `square` next turn (one die of 1-6 from behind it).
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

/** The move a bot makes with the dice it has left (null when there is none). */
export const botMove = (state: LudoState, rng: () => number = Math.random): { token: number; die: number } | null => {
  const moves = legalMoves(state);
  if (moves.length === 0) return null;
  if (state.difficulty === 'easy' || moves.length === 1) {
    const m = moves[Math.floor(rng() * moves.length)];
    return { token: m.token, die: m.die };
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
      // With a die still to come, a hard bot also looks at the best follow-up.
      if (state.dice.length === 2) {
        const after = move(state, m.token, m.die);
        if (after.phase === 'move' && after.current === me) {
          const follow = legalMoves(after);
          if (follow.some(f => f.captures.length)) s += 25;
        }
      }
    } else {
      s += m.to * 0.15;
    }
    return s + rng() * 2; // a little variety between equal moves
  };

  const best = moves.reduce((b, m) => (score(m) > score(b) ? m : b));
  return { token: best.token, die: best.die };
};

export const rollDie = (rng: () => number = Math.random): number => 1 + Math.floor(rng() * 6);
export const rollDice = (rules: LudoRules, rng: () => number = Math.random): number[] =>
  Array.from({ length: diceCount(rules) }, () => rollDie(rng));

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
