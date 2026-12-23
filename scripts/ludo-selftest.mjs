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
const ONE = { ...L.DEFAULT_RULES, twoDice: false };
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
test('two players sit opposite each other; everyone starts in the yard; two dice by default', () => {
  const g = L.newGame(seats(2));
  assert.deepEqual(g.players.map(p => p.colour), ['red', 'yellow']);
  assert.ok(g.players.every(p => p.tokens.every(t => t === Y)));
  assert.equal(g.rules.twoDice, true);
  assert.equal(L.roll(g, [6]), g, 'one die is refused in a two-dice game');
  assert.equal(L.roll(at([[Y, Y, Y, Y], [Y, Y, Y, Y]], { rules: ONE }), [6, 1]).phase, 'roll', 'two dice are refused in a one-die game');
});

// --- One die (classic) ---
test('one die: a 6 is needed to come out, and earns another roll', () => {
  const g = at([[Y, Y, Y, Y], [Y, Y, Y, Y]], { rules: ONE });
  const four = L.roll(g, [4]);
  assert.equal(four.current, 1, 'no move with a 4: turn passes');
  assert.match(four.message, /need a 6/);
  const six = L.roll(g, [6]);
  assert.equal(six.phase, 'move');
  assert.equal(L.legalMoves(six).length, 1, 'tokens in the yard give one move, not four');
  const out = L.move(six, 0);
  assert.equal(out.players[0].tokens[0], 0);
  assert.equal(out.current, 0);
  assert.equal(out.phase, 'roll');
});
test('one die: three 6s in a row end the go', () => {
  let g = at([[10, 20, 30, Y], [Y, Y, Y, Y]], { rules: ONE });
  g = L.move(L.roll(g, [6]), 0);
  g = L.move(L.roll(g, [6]), 0);
  const third = L.roll(g, [6]);
  assert.equal(third.current, 1);
  assert.equal(third.players[0].tokens[0], 22, 'the third 6 is not moved');
});
test('landing on a lone opponent sends it back to its yard, and earns a roll', () => {
  // Red at 2 (square 2); Yellow at progress 31 = square (26 + 31) % 52 = 5.
  const g = at([[2, Y, Y, Y], [31, Y, Y, Y]], { rules: ONE });
  const r = L.roll(g, [3]);
  assert.equal(L.legalMoves(r)[0].captures.length, 1);
  const m = L.move(r, 0);
  assert.equal(m.players[1].tokens[0], Y);
  assert.equal(m.current, 0, 'bonus roll');
  assert.match(m.message, /back to the yard! Roll again!/);
  const noBonus = L.move(L.roll(at([[2, Y, Y, Y], [31, Y, Y, Y]], { rules: { ...ONE, bonusRolls: false } }), [3]), 0);
  assert.equal(noBonus.current, 1);
});
test('safe squares (starts and stars) protect a token, unless switched off', () => {
  // Square 8 is a star. Yellow at progress 34 sits on it.
  const g = at([[5, Y, Y, Y], [34, Y, Y, Y]], { rules: ONE });
  assert.ok(L.isSafeSquare(8));
  assert.equal(L.legalMoves(L.roll(g, [3]))[0].captures.length, 0);
  const off = at([[5, Y, Y, Y], [34, Y, Y, Y]], { rules: { ...ONE, safeSquares: false } });
  assert.equal(L.legalMoves(L.roll(off, [3]))[0].captures.length, 1);
});
test('the exact number is needed to get home', () => {
  const g = at([[53, Y, Y, Y], [Y, Y, Y, Y]], { rules: ONE });
  assert.equal(L.roll(g, [4]).current, 1, 'a 4 is too many');
  const home = L.move(L.roll(g, [3]), 0);
  assert.equal(home.players[0].tokens[0], L.HOME);
  assert.equal(home.current, 0, 'getting home earns a roll');
});
test('tokens in the home column are off the shared track', () => {
  assert.equal(L.trackSquare('red', 52), null);
  assert.equal(L.trackSquare('red', 50), 50);
  const m = L.move(L.roll(at([[48, Y, Y, Y], [Y, Y, Y, Y]], { rules: ONE }), [5]), 0);
  assert.equal(m.players[0].tokens[0], 53, 'a token turns into its home column, never round again');
});
test('blockades (if chosen) cannot be passed or landed on', () => {
  const rules = { ...ONE, blockades: true };
  // Yellow's two tokens at progress 31 sit on square 5.
  const g = at([[2, Y, Y, Y], [31, 31, Y, Y]], { rules, phase: 'move' });
  assert.equal(L.legalMoves(g, 3).length, 0, 'landing on it');
  assert.equal(L.legalMoves(g, 5).length, 0, 'passing it');
  assert.equal(L.legalMoves(g, 2).length, 1, 'stopping short is fine');
  const open = at([[2, Y, Y, Y], [31, 31, Y, Y]], { rules: ONE, phase: 'move' });
  assert.equal(L.legalMoves(open, 3)[0].captures.length, 2, 'without the rule both are sent back');
});

// --- Two dice (street) ---
test('two dice: a 6 on either die brings a token out, and the other die moves', () => {
  const g = L.newGame(seats(2));
  assert.equal(L.roll(g, [5, 4]).current, 1, 'no 6, no move');
  const r = L.roll(g, [6, 4]);
  assert.equal(r.phase, 'move');
  assert.deepEqual(L.legalMoves(r).map(m => m.die), [6], 'only the 6 can be used first');
  const out = L.move(r, 0);
  assert.equal(out.players[0].tokens[0], 0);
  assert.equal(out.phase, 'move', 'the 4 is still to use');
  assert.deepEqual(out.dice, [4]);
  assert.match(out.message, /Now use the 4/);
  const done = L.move(out, 0);
  assert.equal(done.players[0].tokens[0], 4);
  assert.equal(done.current, 1, 'a 6 and a 4 is not a double 6: no roll again');
});
test('two dice: each die can go on a different token', () => {
  const g = at([[10, 20, Y, Y], [Y, Y, Y, Y]]);
  let r = L.roll(g, [3, 5]);
  r = L.move(r, 0, 3);
  r = L.move(r, 1, 5);
  assert.deepEqual(r.players[0].tokens.slice(0, 2), [13, 25]);
  assert.equal(r.current, 1);
});
test('two dice: move() refuses a die you do not have', () => {
  const r = L.roll(at([[10, Y, Y, Y], [Y, Y, Y, Y]]), [3, 5]);
  assert.equal(L.move(r, 0, 6), r);
});
test('two dice: double 6 earns another roll, and three in a row end the go', () => {
  let g = at([[10, 20, 30, 40], [Y, Y, Y, Y]]);
  g = L.roll(g, [6, 6]);
  g = L.move(L.move(g, 0), 0);
  assert.equal(g.current, 0);
  assert.equal(g.phase, 'roll');
  g = L.move(L.move(L.roll(g, [6, 6]), 1), 1);
  const third = L.roll(g, [6, 6]);
  assert.equal(third.current, 1);
  assert.match(third.message, /three double 6s/);
});
test('two dice: a die that cannot be used is dropped', () => {
  // Red at 53 needs exactly 3. Rolling 3 + 5 uses the 3 and drops the 5.
  const r = L.move(L.roll(at([[53, 56, 56, Y], [Y, Y, Y, Y]]), [3, 5]), 0);
  assert.equal(r.players[0].tokens[0], L.HOME);
  assert.equal(r.current, 0, 'getting home still earns a roll');
  assert.match(r.message, /The 5 can't be used. Roll again!/);
});
test('two dice: you can capture with the first die and keep moving with the second', () => {
  const r = L.move(L.roll(at([[2, Y, Y, Y], [31, Y, Y, Y]]), [3, 1]), 0, 3);
  assert.equal(r.players[1].tokens[0], Y);
  assert.equal(r.phase, 'move');
  const after = L.move(r, 0);
  assert.equal(after.current, 0, 'the capture earned a roll');
  assert.equal(after.phase, 'roll');
});
test('the first player with all four tokens home wins', () => {
  const w = L.move(L.roll(at([[56, 56, 56, 55], [10, Y, Y, Y]]), [1, 4]), 3, 1);
  assert.equal(w.phase, 'over');
  assert.equal(w.winner, 0);
  assert.equal(L.roll(w, [6, 6]), w, 'nothing moves after the end');
});
test('bots take a capture when they can', () => {
  for (const difficulty of ['medium', 'hard']) {
    const r = L.roll(at([[2, 40, Y, Y], [31, Y, Y, Y]], { difficulty }), [3, 1]);
    assert.deepEqual(L.botMove(r, seeded(1)), { token: 0, die: 3 }, difficulty);
  }
});

// Whole games: always legal, cards (tokens) conserved, and every game finishes.
let games = 0;
const variants = [L.DEFAULT_RULES, ONE, { twoDice: true, safeSquares: false, bonusRolls: false, blockades: false }, { twoDice: true, safeSquares: true, bonusRolls: true, blockades: true }, { twoDice: false, safeSquares: true, bonusRolls: true, blockades: true }];
for (const rules of variants) {
  for (const players of [2, 3, 4]) {
    for (let k = 0; k < 40; k++) {
      const rng = seeded(k * 7919 + players);
      let g = L.newGame(Array.from({ length: players }, (_, i) => ({ name: `P${i}`, isBot: true })), ['easy', 'medium', 'hard'][k % 3], rules);
      let steps = 0;
      while (g.phase !== 'over' && steps++ < 20000) {
        if (g.phase === 'roll') { g = L.roll(g, L.rollDice(g.rules, rng)); continue; }
        const choice = L.botMove(g, rng);
        assert.notEqual(choice, null, 'a bot always has a move in the move phase');
        const next = L.move(g, choice.token, choice.die);
        assert.notEqual(next, g, 'the bot move is accepted');
        g = next;
        for (const p of g.players) for (const x of p.tokens) assert.ok(x >= -1 && x <= 56);
        if (g.phase === 'move') assert.ok(L.legalMoves(g).length > 0, 'move phase always has a move');
      }
      assert.equal(g.phase, 'over', `game finishes (${players} players)`);
      assert.ok(g.players[g.winner].tokens.every(x => x === L.HOME));
      games++;
    }
  }
}
n++;

console.log(`ludo self-test: ${n} checks passed, ${games} full games played to a finish`);
