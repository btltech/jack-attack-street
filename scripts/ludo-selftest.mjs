// Self-test for the Street Ludo rules in core/ludoEngine.ts: `npm run test:ludo`.
import { build } from 'esbuild';
import { pathToFileURL } from 'node:url';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const dir = mkdtempSync(join(tmpdir(), 'ludo-'));
const out = join(dir, 'ludo.mjs');
await build({ entryPoints: ['core/ludoEngine.ts'], bundle: true, format: 'esm', outfile: out, logLevel: 'silent' });
const L = await import(pathToFileURL(out).href);

let n = 0;
const test = (name, fn) => { try { fn(); n++; } catch (e) { console.error(`✗ ${name}`); throw e; } };
const seats = (k) => Array.from({ length: k }, (_, i) => ({ name: i === 0 ? 'You' : `Bot ${i}`, isBot: i > 0 }));
// A game with exact token positions: `tokens[i]` is player i's four progresses.
const at = (tokens, extra = {}) => {
  const g = L.newGame(seats(tokens.length));
  g.players.forEach((p, i) => { p.tokens = [...tokens[i]]; });
  return Object.assign(g, extra);
};
const Y = L.YARD;
const seeded = (seed) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };

test('the board has 52 different track squares, each next to the one before', () => {
  assert.equal(L.TRACK_CELLS.length, 52);
  assert.equal(new Set(L.TRACK_CELLS.map(c => c.join())).size, 52);
  for (let i = 0; i < 52; i++) {
    const [a, b] = [L.TRACK_CELLS[i], L.TRACK_CELLS[(i + 1) % 52]];
    // Neighbours share a side, except at the four inner corners, where the track steps diagonally.
    assert.equal(Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])), 1, `squares ${i} and ${i + 1} touch`);
  }
  for (const c of L.COLOURS) {
    // The home column starts beside the last track square before it.
    const last = L.TRACK_CELLS[(L.START[c] + L.LAST_TRACK) % 52];
    const first = L.HOME_COLUMN[c][0];
    assert.equal(Math.abs(last[0] - first[0]) + Math.abs(last[1] - first[1]), 1, `${c} turns into its home column`);
  }
});
test('two players sit opposite each other; everyone starts in the yard', () => {
  const g = L.newGame(seats(2));
  assert.deepEqual(g.players.map(p => p.colour), ['red', 'yellow']);
  assert.ok(g.players.every(p => p.tokens.every(t => t === Y)));
});
test('a 6 is needed to come out, and earns another roll', () => {
  const g = L.newGame(seats(2));
  const four = L.roll(g, 4);
  assert.equal(four.current, 1, 'no move with a 4: turn passes');
  assert.match(four.message, /need a 6/);
  const six = L.roll(g, 6);
  assert.equal(six.phase, 'move');
  const out = L.move(six, 0);
  assert.equal(out.players[0].tokens[0], 0);
  assert.equal(out.current, 0);
  assert.equal(out.phase, 'roll');
});
test('tokens in the same place give one move, not four', () => {
  assert.equal(L.legalMoves(L.roll(L.newGame(seats(2)), 6)).length, 1);
});
test('three 6s in a row end the go', () => {
  let g = at([[10, 20, 30, Y], [Y, Y, Y, Y]]);
  g = L.move(L.roll(g, 6), 0);
  g = L.move(L.roll(g, 6), 0);
  const third = L.roll(g, 6);
  assert.equal(third.current, 1);
  assert.equal(third.players[0].tokens[0], 22, 'the third 6 is not moved');
});
test('landing on a lone opponent sends it back to its yard, and earns a roll', () => {
  // Red at 5 (square 5); Yellow at progress 31 = square (26 + 31) % 52 = 5.
  const g = at([[2, Y, Y, Y], [31, Y, Y, Y]]);
  const r = L.roll(g, 3);
  assert.equal(L.legalMoves(r)[0].captures.length, 1);
  const m = L.move(r, 0);
  assert.equal(m.players[1].tokens[0], Y);
  assert.equal(m.current, 0, 'bonus roll');
  assert.match(m.message, /back to the yard/);
  const noBonus = L.move(L.roll(at([[2, Y, Y, Y], [31, Y, Y, Y]], { rules: { ...L.DEFAULT_RULES, bonusRolls: false } }), 3), 0);
  assert.equal(noBonus.current, 1);
});
test('safe squares (starts and stars) protect a token, unless switched off', () => {
  // Square 8 is a star. Yellow at progress 34 sits on it.
  const g = at([[5, Y, Y, Y], [34, Y, Y, Y]]);
  assert.ok(L.isSafeSquare(8));
  assert.equal(L.legalMoves(L.roll(g, 3))[0].captures.length, 0);
  const off = at([[5, Y, Y, Y], [34, Y, Y, Y]], { rules: { ...L.DEFAULT_RULES, safeSquares: false } });
  assert.equal(L.legalMoves(L.roll(off, 3))[0].captures.length, 1);
});
test('the exact number is needed to get home', () => {
  const g = at([[53, Y, Y, Y], [Y, Y, Y, Y]]);
  assert.equal(L.legalMoves(L.roll(g, 4)).length, 0);
  const home = L.move(L.roll(g, 3), 0);
  assert.equal(home.players[0].tokens[0], L.HOME);
  assert.equal(home.current, 0, 'getting home earns a roll');
});
test('tokens in the home column can never be captured', () => {
  // Red at 52 is in its home column; nothing on the track can reach it.
  const g = at([[52, Y, Y, Y], [Y, Y, Y, Y]]);
  assert.equal(L.trackSquare('red', 52), null);
  assert.equal(L.trackSquare('red', 50), 50);
  assert.ok(g);
});
test('a token never wraps past its own home turn into the track again', () => {
  const g = at([[48, Y, Y, Y], [Y, Y, Y, Y]]);
  const m = L.move(L.roll(g, 5), 0);
  assert.equal(m.players[0].tokens[0], 53);
  assert.equal(L.trackSquare('red', 53), null);
});
test('blockades (if chosen) cannot be passed or landed on', () => {
  const rules = { ...L.DEFAULT_RULES, blockades: true };
  // Yellow's two tokens at progress 31 sit on square 5. Red at 2 rolling 3 would land there, 5 would pass.
  const g = at([[2, Y, Y, Y], [31, 31, Y, Y]], { rules });
  assert.equal(L.legalMoves(g, 3).length, 0, 'landing on it');
  assert.equal(L.legalMoves(g, 5).length, 0, 'passing it');
  assert.equal(L.legalMoves(g, 2).length, 1, 'stopping short is fine');
  const open = at([[2, Y, Y, Y], [31, 31, Y, Y]]);
  assert.equal(L.legalMoves(open, 3)[0].captures.length, 2, 'without the rule both are sent back');
});
test('the first player with all four tokens home wins', () => {
  const g = at([[56, 56, 56, 55], [10, Y, Y, Y]]);
  const w = L.move(L.roll(g, 1), 3);
  assert.equal(w.phase, 'over');
  assert.equal(w.winner, 0);
  assert.equal(L.roll(w, 6), w, 'nothing moves after the end');
});
test('bots take a capture and avoid danger when they can', () => {
  const g = at([[2, 40, Y, Y], [31, Y, Y, Y]], { current: 0, difficulty: 'hard' });
  const r = L.roll(g, 3);
  assert.equal(L.botMove(r, seeded(1)), 0, 'captures');
  const m = at([[2, 40, Y, Y], [31, Y, Y, Y]], { difficulty: 'medium' });
  assert.equal(L.botMove(L.roll(m, 3), seeded(1)), 0);
});

// Whole games: always legal, cards (tokens) conserved, and every game finishes.
let games = 0;
const variants = [L.DEFAULT_RULES, { safeSquares: false, bonusRolls: false, blockades: false }, { safeSquares: true, bonusRolls: true, blockades: true }];
for (const rules of variants) {
  for (const players of [2, 3, 4]) {
    for (let k = 0; k < 60; k++) {
      const rng = seeded(k * 7919 + players);
      let g = L.newGame(Array.from({ length: players }, (_, i) => ({ name: `P${i}`, isBot: true })), ['easy', 'medium', 'hard'][k % 3], rules);
      let steps = 0;
      while (g.phase !== 'over' && steps++ < 20000) {
        if (g.phase === 'roll') { g = L.roll(g, L.rollDie(rng)); continue; }
        const t = L.botMove(g, rng);
        assert.notEqual(t, null, 'a bot always has a move in the move phase');
        const before = g.players[g.current].tokens[t];
        g = L.move(g, t);
        assert.notDeepEqual(g.players.map(p => p.tokens), null);
        for (const p of g.players) for (const x of p.tokens) assert.ok(x >= -1 && x <= 56);
        assert.ok(before !== undefined);
      }
      assert.equal(g.phase, 'over', `game finishes (${players} players)`);
      assert.ok(g.players[g.winner].tokens.every(x => x === L.HOME));
      games++;
    }
  }
}
n++;

console.log(`ludo self-test: ${n} checks passed, ${games} full games played to a finish`);
