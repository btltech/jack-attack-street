// Self-test for the card rules in core/game.ts and core/roomEngine.ts: `npm run test:rules`.
import { build } from 'esbuild';
import { pathToFileURL } from 'node:url';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const dir = mkdtempSync(join(tmpdir(), 'rules-'));
const load = async (entry, name) => {
  const out = join(dir, name);
  await build({ entryPoints: [entry], bundle: true, format: 'esm', outfile: out, logLevel: 'silent' });
  return import(pathToFileURL(out).href);
};
const G = await load('core/game.ts', 'game.mjs');
const R = await load('core/roomEngine.ts', 'room.mjs');
const T = await load('core/types.ts', 'types.mjs');
const { Suit, Rank, Difficulty, GameMode } = T;

let n = 0;
const test = (name, fn) => { fn(); n++; };
const LETTER = { '♥': 'H', '♦': 'D', '♣': 'C', '♠': 'S' };
const c = (rank, suit) => ({ id: `${LETTER[suit]}-${rank}-t`, rank, suit });
const { Hearts: H, Diamonds: D, Clubs: C, Spades: S } = Suit;

// A table with exact hands: `hands[i]` is player i's hand, `top` the discard, player 0 to move.
const table = (hands, top, extra = {}) => {
  const g = G.createNewGame(hands.length, Difficulty.Medium, GameMode.LocalMultiplayer);
  g.players.forEach((p, i) => { p.hand = hands[i]; });
  g.discardPile = [top];
  g.currentPlayerIndex = 0;
  g.showPassScreen = false;
  return Object.assign(g, extra);
};
const filler = () => [c(Rank.Three, H), c(Rank.Four, C), c(Rank.Six, D)];

// ---- 1. Deal and win ----
test('3 players are dealt 7 cards each', () => {
  const g = G.createNewGame(3, Difficulty.Medium, GameMode.VsBot);
  assert.deepEqual(g.players.map(p => p.hand.length), [7, 7, 7]);
  assert.equal(g.players.length + 0, 3);
});
// ---- Undo never rewinds an opponent ----
test('undo is gone once the turn passes', () => {
  const g = table([[c(Rank.Five, S), c(Rank.Six, S)], filler()], c(Rank.Nine, S));
  const next = G.playCard(G.saveStateForUndo(g), g.players[0].hand[0].id);
  assert.equal(next.currentPlayerIndex, 1);
  assert.equal(next.canUndo, false);
  assert.equal(G.undoLastMove(next), null);
});
test('undo stays while it is still your go (Queen), and goes when you pick up', () => {
  const g = table([[c(Rank.Queen, S), c(Rank.Six, D)], filler()], c(Rank.Nine, S));
  const next = G.playCard(G.saveStateForUndo(g), g.players[0].hand[0].id);
  assert.equal(next.currentPlayerIndex, 0);
  assert.equal(next.canUndo, true);
  assert.equal(G.undoLastMove(next).players[0].hand.length, 2);
  assert.equal(G.drawCard(next).canUndo, false);
});
test('first player to get rid of every card wins', () => {
  const g = table([[c(Rank.Five, S)], filler(), filler()], c(Rank.Nine, S));
  const next = G.playCard(g, g.players[0].hand[0].id);
  assert.equal(next.winnerId, g.players[0].id);
});

// ---- 2. King reverses ----
test('King reverses the direction (3 players)', () => {
  const g = table([[c(Rank.King, S), c(Rank.Three, S), c(Rank.Five, D)], filler(), filler()], c(Rank.Nine, S));
  const next = G.playCard(g, g.players[0].hand[0].id);
  assert.equal(next.direction, -1);
  assert.equal(next.currentPlayerIndex, 2); // anticlockwise: the player on the other side moves
  assert.equal(next.pendingSwap, false);
  assert.equal(next.players[0].hand.length, 2, 'no hand swap');
  const again = G.playCard(next, next.players[2].hand[0].id);
  const reversedBack = G.playCard(
    { ...again, players: again.players.map((p, i) => i === 1 ? { ...p, hand: [c(Rank.King, D), c(Rank.Four, H)] } : p), discardPile: [c(Rank.Nine, D)] },
    'D-K-t');
  assert.equal(reversedBack.direction, 1, 'a second King reverses back');
});
test('King with 2 players hands the turn straight back', () => {
  const g = table([[c(Rank.King, S), c(Rank.Three, S)], filler()], c(Rank.Nine, S));
  const next = G.playCard(g, g.players[0].hand[0].id);
  assert.equal(next.currentPlayerIndex, 0);
});
test('Ace goes on anything, then its player names the next suit', () => {
  const g = table([[c(Rank.Ace, H), c(Rank.Three, S), c(Rank.Five, D)], [c(Rank.Four, D), c(Rank.Four, C)], filler()], c(Rank.Nine, S));
  assert.equal(G.canPlay(g, c(Rank.Ace, H)), true, 'Ace of another suit and rank');
  const a = G.playCard(g, 'H-A-t');
  assert.equal(a.pendingSuitChoice, true);
  assert.equal(a.currentPlayerIndex, 0, 'still choosing');
  assert.equal(G.playCard(a, 'S-3-t'), a, 'no playing on while a suit is chosen');
  const b = G.chooseSuit(a, D);
  assert.equal(b.chosenSuit, D);
  assert.equal(b.currentPlayerIndex, 1);
  assert.equal(G.canPlay(b, c(Rank.Four, D)), true);
  assert.equal(G.canPlay(b, c(Rank.Four, C)), false, 'the named suit replaces the Ace\'s own');
  assert.equal(G.canPlay(b, c(Rank.Ace, S)), true, 'another Ace always goes');
});
test('Ace cannot answer an attack or an 8, but does cover a Queen', () => {
  assert.equal(G.isValidMove(c(Rank.Ace, S), c(Rank.Two, S), 2, null), false);
  assert.equal(G.isPlayable(c(Rank.Ace, S), { top: c(Rank.Eight, S), pendingPickup: 0, chosenSuit: null, coverRequired: false, pendingSkip: true }), false);
  assert.equal(G.isValidMove(c(Rank.Ace, H), c(Rank.Queen, S), 0, null, undefined, true), true);
});
test('Ace switched off is an ordinary card', () => {
  const rules = { enableAceSuit: false };
  const g = table([[c(Rank.Ace, S), c(Rank.Three, S), c(Rank.Five, D)], filler(), filler()], c(Rank.Nine, S));
  assert.equal(G.canPlay(g, c(Rank.Ace, H), rules), false);
  const next = G.playCard(g, 'S-A-t', rules);
  assert.equal(next.pendingSuitChoice, false);
  assert.equal(next.currentPlayerIndex, 1);
});
test('a bot names the suit it holds most of', () => {
  const g = table([[c(Rank.Ace, S), c(Rank.Three, D), c(Rank.Five, D), c(Rank.Six, C)], filler()], c(Rank.Nine, S));
  const a = G.playCard(g, 'S-A-t');
  assert.equal(G.botChooseSuit(a).chosenSuit, D);
});
test('7 does not peek', () => {
  const g = table([[c(Rank.Seven, S), c(Rank.Three, S), c(Rank.Five, D)], filler(), filler()], c(Rank.Nine, S));
  const next = G.playCard(g, g.players[0].hand[0].id);
  assert.equal(next.peekingCard, null);
  assert.equal(next.currentPlayerIndex, 1);
});

// ---- 3. 8 misses a go ----
test('8: the next player misses a go unless they play an 8', () => {
  const g = table([[c(Rank.Eight, S), c(Rank.Three, S), c(Rank.Five, D)], [c(Rank.Nine, S), c(Rank.Four, S)], filler()], c(Rank.Nine, S));
  const a = G.playCard(g, 'S-8-t');
  assert.equal(a.currentPlayerIndex, 1);
  assert.equal(a.pendingSkip, true);
  assert.equal(G.canPlay(a, a.players[1].hand[0]), false, 'a matching 9 is not enough');
  const b = G.drawCard(a);
  assert.equal(b.currentPlayerIndex, 2, 'missed the go');
  assert.equal(b.players[1].hand.length, 2, 'missing a go draws nothing');
  assert.equal(b.pendingSkip, false);
});
test('8: answering with an 8 passes the miss on', () => {
  const g = table([[c(Rank.Eight, S), c(Rank.Three, S), c(Rank.Five, D)], [c(Rank.Eight, H), c(Rank.Four, H), c(Rank.Six, C)], filler()], c(Rank.Nine, S));
  const a = G.playCard(g, 'S-8-t');
  assert.equal(G.canPlay(a, c(Rank.Eight, H)), true);
  const b = G.playCard(a, 'H-8-t');
  assert.equal(b.currentPlayerIndex, 2);
  assert.equal(b.pendingSkip, true);
  assert.equal(G.drawCard(b).currentPlayerIndex, 0);
});
test('8 with 2 players: the other player misses, so the turn comes back', () => {
  const g = table([[c(Rank.Eight, S), c(Rank.Three, S), c(Rank.Five, D)], filler()], c(Rank.Nine, S));
  const a = G.playCard(g, 'S-8-t');
  assert.equal(G.getBotDecision(a).action, 'draw');
  assert.equal(G.drawCard(a).currentPlayerIndex, 0);
});

// ---- 4. Black Jack and Red Jack ----
test('Black Jack makes the next player pick up 5, and can be stacked', () => {
  const g = table([[c(Rank.Jack, S), c(Rank.Three, S)], [c(Rank.Jack, C), c(Rank.Five, H)], filler()], c(Rank.Nine, S));
  const a = G.playCard(g, 'S-J-t');
  assert.equal(a.pendingPickup, 5);
  assert.equal(a.currentPlayerIndex, 1);
  const b = G.playCard(a, 'C-J-t');
  assert.equal(b.pendingPickup, 10);
});
test('Red Jack (the lot version, default) cancels a stacked +10', () => {
  const g = table([[c(Rank.Jack, H), c(Rank.Three, S), c(Rank.Five, D)], filler(), filler()], c(Rank.Jack, C), { pendingPickup: 10 });
  assert.equal(G.playCard(g, 'H-J-t').pendingPickup, 0);
});
test('Red Jack (one Black Jack version) takes 5 off, and the rest goes on', () => {
  const rules = { redJack: 'one' };
  const g = table([[c(Rank.Jack, H), c(Rank.Three, S), c(Rank.Five, D)], [c(Rank.Jack, D), c(Rank.Four, H), c(Rank.Six, C)], filler()], c(Rank.Jack, C), { pendingPickup: 10 });
  const a = G.playCard(g, 'H-J-t', rules);
  assert.equal(a.pendingPickup, 5);
  assert.equal(a.currentPlayerIndex, 1);
  assert.equal(G.canPlay(a, c(Rank.Jack, D), rules), true, 'a Red Jack answers the rest');
  assert.equal(G.canPlay(a, c(Rank.Four, H), rules), false);
  assert.equal(G.playCard(a, 'D-J-t', rules).pendingPickup, 0);
});
test('Red Jack cancels a Black Jack attack', () => {
  const g = table([[c(Rank.Jack, S), c(Rank.Three, S)], [c(Rank.Jack, H), c(Rank.Five, H)], filler()], c(Rank.Nine, S));
  const a = G.playCard(g, 'S-J-t');
  assert.equal(G.isValidMove(a.players[1].hand[0], a.discardPile.at(-1), a.pendingPickup, null), true);
  assert.equal(G.isValidMove(a.players[1].hand[1], a.discardPile.at(-1), a.pendingPickup, null), false);
  const b = G.playCard(a, 'H-J-t');
  assert.equal(b.pendingPickup, 0);
});
test('picking up takes the whole pile and ends the turn', () => {
  const g = table([[c(Rank.Jack, S), c(Rank.Three, S)], [c(Rank.Five, H)], filler()], c(Rank.Nine, S), {});
  g.deck = Array.from({ length: 20 }, (_, i) => ({ ...c(Rank.Ten, [H, D, C, S][i % 4]), id: `d${i}` }));
  const a = G.playCard(g, 'S-J-t');
  const b = G.drawCard(a);
  assert.equal(b.players[1].hand.length, 6);
  assert.equal(b.pendingPickup, 0);
  assert.equal(b.currentPlayerIndex, 2);
});

// ---- 5. 2s ----
test('2 makes the next player pick up 2; another 2 passes it on', () => {
  const g = table([[c(Rank.Two, S), c(Rank.Three, S)], [c(Rank.Two, H), c(Rank.Five, C)], filler()], c(Rank.Nine, S));
  const a = G.playCard(g, 'S-2-t');
  assert.equal(a.pendingPickup, 2);
  assert.equal(G.playCard(a, 'H-2-t').pendingPickup, 4);
});
const jackOnTwo = (rules) => {
  const g = table([[c(Rank.Two, S), c(Rank.Three, S)], [c(Rank.Jack, C), c(Rank.Jack, H), c(Rank.Five, D)], filler()], c(Rank.Nine, S));
  const a = G.playCard(g, 'S-2-t', rules);
  const top = a.discardPile.at(-1);
  return { a, top, bj: a.players[1].hand[0], rj: a.players[1].hand[1] };
};
test('2: a Jack cannot answer it in the "2 only" version (the default)', () => {
  const { a, top, bj, rj } = jackOnTwo(undefined);
  assert.equal(G.isValidMove(bj, top, a.pendingPickup, null), false);
  assert.equal(G.isValidMove(rj, top, a.pendingPickup, null), false);
});
test('2: a Black or Red Jack can answer it in the "2 or a Jack" version', () => {
  const rules = { twoDefence: 'jack' };
  const { a, top, bj, rj } = jackOnTwo(rules);
  assert.equal(G.isValidMove(bj, top, a.pendingPickup, null, rules), true);
  assert.equal(G.isValidMove(rj, top, a.pendingPickup, null, rules), true);
  assert.equal(G.playCard(a, 'H-J-t', rules).pendingPickup, 0, 'Red Jack cancels the 2');
  assert.equal(G.playCard(a, 'C-J-t', rules).pendingPickup, 7, 'Black Jack answers with +5 on top');
  assert.equal(G.isValidMove(c(Rank.Five, D), top, a.pendingPickup, null, rules), false);
});
test('a Red Jack is an ordinary card when nothing is attacking', () => {
  const g = table([[c(Rank.Jack, H), c(Rank.Three, S)], filler(), filler()], c(Rank.Nine, H));
  const next = G.playCard(g, 'H-J-t', { twoDefence: 'jack' });
  assert.equal(next.pendingPickup, 0);
  assert.equal(next.currentPlayerIndex, 1);
});

// ---- 6. Queens must be covered ----
const queenTable = (rules) => {
  const g = table([[c(Rank.Queen, S), c(Rank.Five, S), c(Rank.Nine, H), c(Rank.Four, D)], filler(), filler()], c(Rank.Ten, S));
  g.deck = Array.from({ length: 10 }, (_, i) => ({ ...c(Rank.Ten, C), id: `q${i}` }));
  return G.playCard(g, 'S-Q-t', rules);
};
test('Queen: the same player moves again and must cover it', () => {
  const a = queenTable(undefined);
  assert.equal(a.currentPlayerIndex, 0);
  assert.equal(a.coverRequired, true);
  assert.equal(a.pendingSuitChoice, false);
});
test('Queen (same suit version): only that suit, or a Queen, covers it', () => {
  const a = queenTable(undefined);
  const top = a.discardPile.at(-1);
  const ok = (card) => G.isValidMove(card, top, 0, a.chosenSuit, undefined, a.coverRequired);
  assert.equal(ok(c(Rank.Five, S)), true);
  assert.equal(ok(c(Rank.Nine, H)), false);
  assert.equal(ok(c(Rank.Queen, H)), true);
});
test('Queen (any suit version): any card covers it', () => {
  const rules = { queenCover: 'any' };
  const a = queenTable(rules);
  const top = a.discardPile.at(-1);
  assert.equal(G.isValidMove(c(Rank.Nine, H), top, 0, a.chosenSuit, rules, a.coverRequired), true);
  assert.equal(G.isValidMove(c(Rank.Four, D), top, 0, a.chosenSuit, rules, false), false, 'only while covering');
});
test('Queen: covering it ends the turn normally', () => {
  const a = queenTable(undefined);
  const b = G.playCard(a, 'S-5-t');
  assert.equal(b.coverRequired, false);
  assert.equal(b.currentPlayerIndex, 1);
});
test('Queen: with no cover you pick up one card and the turn passes', () => {
  const a = queenTable(undefined);
  const b = G.drawCard(a);
  assert.equal(b.players[0].hand.length, a.players[0].hand.length + 1);
  assert.equal(b.coverRequired, false);
  assert.equal(b.currentPlayerIndex, 1);
});
test('a Queen is no longer wild', () => {
  const top = c(Rank.Nine, S);
  assert.equal(G.isValidMove(c(Rank.Queen, H), top, 0, null), false);
  assert.equal(G.isValidMove(c(Rank.Queen, S), top, 0, null), true);
});
test('a Queen cannot be played on an attack', () => {
  const g = table([[c(Rank.Two, S), c(Rank.Three, S)], [c(Rank.Queen, S), c(Rank.Five, H)], filler()], c(Rank.Nine, S));
  const a = G.playCard(g, 'S-2-t');
  assert.equal(G.isValidMove(a.players[1].hand[0], a.discardPile.at(-1), a.pendingPickup, null), false);
});
test('a Queen can be switched off', () => {
  const g = table([[c(Rank.Queen, S), c(Rank.Three, S)], filler(), filler()], c(Rank.Nine, S));
  const next = G.playCard(g, 'S-Q-t', { enableQueenCover: false });
  assert.equal(next.coverRequired, false);
  assert.equal(next.currentPlayerIndex, 1);
});
test('a bot that cannot cover a Queen picks up one card instead of breaking the rule', () => {
  const g = table([[c(Rank.Four, D), c(Rank.Six, H)], filler(), filler()], c(Rank.Queen, S), { coverRequired: true });
  assert.equal(G.getBotDecision(g).action, 'draw');
});

// ---- 7. Whole games stay legal and finish, in every version ----
const versions = [
  undefined,
  { queenCover: 'any' },
  { twoDefence: 'jack' },
  { queenCover: 'any', twoDefence: 'jack' },
  { redJack: 'one', noPowerFinish: true, sevenRun: true },
  { multiPlay: false, lastCardCall: false, enableAceSuit: false },
  { enableSkip: false, enableStacking: false, sevenRun: true, twoDefence: 'jack', redJack: 'one' },
];
let games = 0;
for (const rules of versions) {
  for (const players of [2, 3, 4]) {
    for (let k = 0; k < 40; k++) {
      let g = G.createNewGame(players, [Difficulty.Easy, Difficulty.Medium, Difficulty.Hard][k % 3], GameMode.LocalMultiplayer);
      g.showPassScreen = false;
      let turns = 0;
      // Easy bots play at random, and about 1 game in 5,000 runs past 4,000 turns before ending
      while (!g.winnerId && turns++ < 20000) {
        const before = g.players.reduce((t, p) => t + p.hand.length, 0) + g.deck.length + g.discardPile.length;
        assert.equal(before, 52, 'cards are conserved');
        if (g.pendingSuitChoice) {
          assert.ok(rules?.enableAceSuit !== false && g.discardPile.at(-1).rank === Rank.Ace, 'only an Ace asks for a suit');
          g = G.botChooseSuit(g, rules);
          continue;
        }
        const d = G.getBotDecision(g, rules);
        if (d.action === 'play') {
          const card = g.players[g.currentPlayerIndex].hand.find(x => x.id === d.cardId);
          assert.ok(card && G.canPlay(g, card, rules), 'bot plays only legal cards');
          if (rules?.noPowerFinish && g.players[g.currentPlayerIndex].hand.length === 1) {
            assert.equal(G.isPowerCard(card, rules), false, 'never finishes on a power card');
          }
          g = G.playCard(g, d.cardId, rules);
        } else {
          g = G.drawCard(g, rules);
        }
        assert.equal(g.pendingSwap, false);
        assert.ok(!(g.pendingSkip && g.pendingPickup > 0), 'a skip and a pick-up never stack up together');
        if (g.chain) assert.equal(g.pendingSuitChoice, false);
        if (rules?.multiPlay === false && !rules?.sevenRun) assert.equal(g.chain ?? null, null);
      }
      assert.ok(g.winnerId, `game finishes (${players} players, ${JSON.stringify(rules)})`);
      games++;
    }
  }
}
n++;

// ---- 8. Online rooms use the same rules ----
test('an online room plays to a finish with bots', () => {
  for (let k = 0; k < 20; k++) {
    let now = 1000;
    const room = R.newRoom('TEST', now);
    assert.equal(R.join(room, 'host', 'Host').ok, true);
    assert.equal(R.start(room, 'host', 3, 'medium', now).ok, true);
    assert.deepEqual(room.game.players.map(p => p.hand.length), [7, 7, 7]);
    let steps = 0;
    while (room.phase === 'playing' && steps++ < 4000) {
      now += 60000;
      R.tick(room, now);
      const v = R.view(room, 'host');
      if (room.phase === 'playing' && room.game.currentPlayerIndex === 0 && !room.game.winnerId) {
        // The human seat plays by the same rules (here: draw if nothing legal, else first legal card).
        const g = room.game;
        let msg;
        if (g.pendingSuitChoice) msg = { t: 'suit', suit: D };
        else {
          if (g.players[0].hand.length === 2 && !v.game.calledLastCard) {
            assert.equal(R.act(room, 'host', { t: 'call' }, now).ok, true);
            assert.equal(R.view(room, 'host').game.calledLastCard, true);
          }
          const legal = room.game.players[0].hand.find(x => G.canPlay(room.game, x));
          msg = legal ? { t: 'play', cardId: legal.id } : { t: 'draw' };
        }
        const res = R.act(room, 'host', msg, now);
        assert.equal(res.ok, true, res.error);
      }
      assert.ok(v.game);
    }
    assert.equal(room.phase, 'over');
  }
});

// ---- Shop power-ups ----
const doubled = (hands, top, extra) => G.startDoubleTime(table(hands, top, extra));

test('Double Time: you go again once after your turn, then play passes normally', () => {
  const g = doubled([[c(Rank.Five, S), c(Rank.Six, S), c(Rank.Seven, S)], filler()], c(Rank.Nine, S));
  const first = G.playCard(g, g.players[0].hand[0].id);
  assert.equal(first.currentPlayerIndex, 0);
  assert.equal(first.extraTurnFor, null);
  assert.equal(G.playCard(first, first.players[0].hand[0].id).currentPlayerIndex, 1);
});
test('Double Time: drawing also ends only the first turn', () => {
  const first = G.drawCard(doubled([[c(Rank.Five, H)], filler()], c(Rank.Nine, S)));
  assert.equal(first.currentPlayerIndex, 0);
  assert.equal(G.drawCard(first).currentPlayerIndex, 1);
});
test('Double Time: it does not cancel an attack, and applies after you pick up', () => {
  const g = doubled([[c(Rank.Five, H)], filler()], c(Rank.Two, S), { pendingPickup: 2 });
  assert.equal(g.pendingPickup, 2);
  const next = G.drawCard(g);
  assert.equal(next.players[0].hand.length, 3);
  assert.equal(next.currentPlayerIndex, 0);
});
test('Double Time: waits while your attack or skip lands on an opponent', () => {
  const attack = doubled([[c(Rank.Two, S), c(Rank.Five, S), c(Rank.Six, D)], filler()], c(Rank.Nine, S));
  const a1 = G.playCard(attack, attack.players[0].hand[0].id);
  assert.equal(a1.currentPlayerIndex, 1);
  assert.equal(a1.extraTurnFor, a1.players[0].id);
  const skip = doubled([[c(Rank.Eight, S), c(Rank.Five, S), c(Rank.Six, D)], filler(), filler()], c(Rank.Nine, S));
  const s1 = G.playCard(skip, skip.players[0].hand[0].id);
  assert.equal(s1.currentPlayerIndex, 1);
  assert.equal(s1.pendingSkip, true);
  assert.equal(s1.extraTurnFor, s1.players[0].id);
  assert.equal(G.drawCard(s1).currentPlayerIndex, 2, 'the skipped player misses, then play goes on');
});
test('Double Time cannot be stacked', () => {
  assert.equal(G.startDoubleTime(doubled([filler(), filler()], c(Rank.Nine, S))), null);
});
test('Wild Card: throw one away without effect, then play any card with its effect', () => {
  const hand = [c(Rank.Two, H), c(Rank.King, D), c(Rank.Two, C), c(Rank.Four, D)];
  const start = G.startWildCard(table([hand, filler()], c(Rank.Nine, S)));
  const thrown = G.wildDiscard(start, hand[0].id);
  assert.equal(thrown.players[0].hand.length, 3);
  assert.equal(thrown.pendingPickup, 0);
  assert.equal(thrown.discardPile.at(-1).rank, Rank.Nine);
  assert.equal(thrown.discardPile.length, 2);
  assert.equal(thrown.currentPlayerIndex, 0);
  assert.equal(G.canPlay(thrown, hand[2]), true);
  const played = G.playCard(thrown, hand[2].id);
  assert.equal(played.discardPile.at(-1).id, hand[2].id);
  assert.equal(played.pendingPickup, 2);
  assert.equal(played.wildStep, null);
  assert.equal(played.currentPlayerIndex, 1);
});
test('Wild Card: refused under attack, free play lost if you draw, last card thrown away wins', () => {
  assert.equal(G.startWildCard(table([filler(), filler()], c(Rank.Two, S), { pendingPickup: 2 })), null);
  const two = G.wildDiscard(G.startWildCard(table([filler(), filler()], c(Rank.Nine, S))), filler()[0].id);
  assert.equal(G.drawCard(two).wildStep, null);
  const last = [c(Rank.Four, D)];
  const won = G.wildDiscard(G.startWildCard(table([last, filler()], c(Rank.Nine, S))), last[0].id);
  assert.equal(won.winnerId, won.players[0].id);
});
test('a power-up clears any earlier Undo', () => {
  const g = G.saveStateForUndo(table([filler(), filler()], c(Rank.Nine, S)));
  assert.equal(G.undoLastMove(G.startDoubleTime(g)), null);
  assert.equal(G.undoLastMove(G.startWildCard(g)), null);
});

// ---- Confusion ----
const allIds = (g) => [...g.deck, ...g.discardPile, ...g.players.flatMap(p => p.hand)].map(x => x.id).sort();
test('Confusion gives the opponent closest to winning a new hand of the same size', () => {
  const g = G.createNewGame(4, Difficulty.Medium, GameMode.VsBot);
  g.deck.push(...g.players[2].hand.splice(0, 4)); // the third seat is down to 3 cards
  const old = g.players[2].hand.map(x => x.id);
  for (let i = 0; i < 50; i++) {
    const next = G.confuseOpponent(g);
    assert.equal(next.players[2].hand.length, 3);
    assert.ok(next.players[2].hand.every(x => !old.includes(x.id)), 'none of the old cards come straight back');
    assert.ok(old.every(id => next.deck.some(x => x.id === id)), 'old cards went back in the deck');
    for (const seat of [0, 1, 3]) assert.deepEqual(next.players[seat].hand, g.players[seat].hand);
    assert.deepEqual(next.discardPile, g.discardPile);
    assert.deepEqual(allIds(next), allIds(g));
    assert.equal(next.currentPlayerIndex, 0);
  }
  assert.deepEqual(g.players[2].hand.map(x => x.id), old, 'the original state is untouched');
});
test('Confusion refills from under the top card, and is refused when there are too few cards', () => {
  const under = [c(Rank.Seven, H), c(Rank.Seven, C)];
  const top = c(Rank.Nine, S);
  const g = table([filler(), [c(Rank.Five, S), c(Rank.Five, D)]], top, { deck: [] });
  g.discardPile = [...under, top];
  const next = G.confuseOpponent(g);
  assert.deepEqual(next.players[1].hand.map(x => x.id).sort(), under.map(x => x.id).sort());
  assert.deepEqual(next.discardPile, [top]);
  assert.deepEqual(allIds(next), allIds(g));
  assert.equal(G.confuseOpponent(table([filler(), filler()], top, { deck: [c(Rank.Ace, H)] })), null);
});

// ---- New rules: doubles, Last card, the start card, house rules ----
test('doubles: after a card you may add more of its rank, then DONE ends the go', () => {
  const g = table([[c(Rank.Five, S), c(Rank.Five, H), c(Rank.Five, C), c(Rank.Nine, D)], filler(), filler()], c(Rank.Nine, S));
  const a = G.playCard(g, 'S-5-t');
  assert.deepEqual(a.chain, { rank: Rank.Five });
  assert.equal(a.currentPlayerIndex, 0);
  assert.equal(G.canPlay(a, c(Rank.Five, H)), true, 'another 5 of a different suit');
  assert.equal(G.canPlay(a, c(Rank.Nine, D)), false, 'only the same rank');
  const b = G.playCard(a, 'H-5-t');
  assert.equal(b.currentPlayerIndex, 0, 'still holding a 5');
  const done = G.drawCard(b);
  assert.equal(done.currentPlayerIndex, 1);
  assert.equal(done.chain, null);
  assert.equal(done.players[0].hand.length, 2, 'DONE draws nothing');
  assert.equal(done.discardPile.at(-1).id, 'H-5-t');
});
test('doubles: the go ends by itself when no card of that rank is left', () => {
  const g = table([[c(Rank.Five, S), c(Rank.Five, H), c(Rank.Nine, D), c(Rank.Ten, D)], filler(), filler()], c(Rank.Nine, S));
  const b = G.playCard(G.playCard(g, 'S-5-t'), 'H-5-t');
  assert.equal(b.chain, null);
  assert.equal(b.currentPlayerIndex, 1);
});
test('doubles: two 2s make +4, and the defender can answer with two more', () => {
  const g = table([[c(Rank.Two, S), c(Rank.Two, H), c(Rank.Nine, D), c(Rank.Ten, D)], [c(Rank.Two, C), c(Rank.Two, D), c(Rank.Six, C)], filler()], c(Rank.Nine, S));
  const a = G.playCard(G.playCard(g, 'S-2-t'), 'H-2-t');
  assert.equal(a.pendingPickup, 4);
  assert.equal(a.currentPlayerIndex, 1);
  const b = G.playCard(G.playCard(a, 'C-2-t'), 'D-2-t');
  assert.equal(b.pendingPickup, 8);
  assert.equal(b.currentPlayerIndex, 2);
});
test('doubles: a Red Jack then a Black Jack cancels and throws back +5', () => {
  const g = table([[c(Rank.Jack, H), c(Rank.Jack, S), c(Rank.Nine, D), c(Rank.Ten, D)], filler(), filler()], c(Rank.Jack, C), { pendingPickup: 5 });
  const a = G.playCard(g, 'H-J-t');
  assert.equal(a.pendingPickup, 0);
  assert.deepEqual(a.chain, { rank: Rank.Jack });
  const b = G.playCard(a, 'S-J-t');
  assert.equal(b.pendingPickup, 5);
  assert.equal(b.currentPlayerIndex, 1);
});
test('doubles: two Kings with 3 players reverse twice; Queens are not doubled (a Queen covers a Queen)', () => {
  const g = table([[c(Rank.King, S), c(Rank.King, H), c(Rank.Nine, D), c(Rank.Ten, D)], filler(), filler()], c(Rank.Nine, S));
  const kk = G.playCard(G.playCard(g, 'S-K-t'), 'H-K-t');
  assert.equal(kk.direction, 1);
  assert.equal(kk.currentPlayerIndex, 1);
  const q = G.playCard(table([[c(Rank.Queen, S), c(Rank.Queen, H), c(Rank.Nine, D)], filler()], c(Rank.Nine, S)), 'S-Q-t');
  assert.equal(q.chain, null);
  assert.equal(q.coverRequired, true);
});
test('doubles: two Aces name one suit at the end; switched off, one card a go', () => {
  const g = table([[c(Rank.Ace, S), c(Rank.Ace, H), c(Rank.Nine, D), c(Rank.Ten, D)], filler()], c(Rank.Nine, C));
  const a = G.playCard(g, 'S-A-t');
  assert.equal(a.pendingSuitChoice, false);
  const b = G.playCard(a, 'H-A-t');
  assert.equal(b.pendingSuitChoice, true);
  const off = G.playCard(table([[c(Rank.Five, S), c(Rank.Five, H), c(Rank.Nine, D)], filler()], c(Rank.Nine, S)), 'S-5-t', { multiPlay: false });
  assert.equal(off.chain, null);
  assert.equal(off.currentPlayerIndex, 1);
});
test('doubles: undo takes back one card at a time while it is still your go', () => {
  const g = table([[c(Rank.Five, S), c(Rank.Five, H), c(Rank.Nine, D)], filler()], c(Rank.Nine, S));
  const a = G.playCard(G.saveStateForUndo(g), 'S-5-t');
  assert.equal(a.canUndo, true);
  assert.equal(G.undoLastMove(a).players[0].hand.length, 3);
});
test('Last card: going down to one card without calling costs 2', () => {
  const g = table([[c(Rank.Five, S), c(Rank.Nine, D)], filler(), filler()], c(Rank.Nine, S));
  g.deck = Array.from({ length: 10 }, (_, i) => ({ ...c(Rank.Ten, C), id: `l${i}` }));
  const forgot = G.playCard(g, 'S-5-t');
  assert.equal(forgot.players[0].hand.length, 3);
  assert.match(forgot.lastAction, /forgot to call Last card/);
  const called = G.playCard(G.callLastCard(g), 'S-5-t');
  assert.equal(called.players[0].hand.length, 1);
  assert.equal(called.lastCardCall, null, 'the call is used up when the go ends');
  assert.equal(G.callLastCard(G.callLastCard(g)), null, 'calling twice does nothing');
  assert.equal(G.playCard(g, 'S-5-t', { lastCardCall: false }).players[0].hand.length, 1, 'switched off');
});
test('Last card: a winning card needs no call, and a bot calls for itself', () => {
  assert.ok(G.playCard(table([[c(Rank.Five, S)], filler()], c(Rank.Nine, S)), 'S-5-t').winnerId);
  const g = table([[c(Rank.Five, S), c(Rank.Nine, D)], filler()], c(Rank.Nine, S));
  g.players[0].isBot = true;
  const next = G.playCard(g, 'S-5-t');
  assert.equal(next.players[0].hand.length, 1);
  assert.match(next.lastAction, /Last card!/);
});
test('Last card: drawing never costs you, even holding one card', () => {
  const g = table([[c(Rank.Five, D)], filler()], c(Rank.Nine, S), { deck: [], discardPile: [c(Rank.Nine, S)] });
  assert.equal(G.drawCard(g).players[0].hand.length, 1);
});
test('a power card turned up to start goes back under the deck', () => {
  for (let k = 0; k < 300; k++) {
    const g = G.createNewGame(2 + (k % 3), Difficulty.Medium, GameMode.VsBot, undefined, `seed-${k}`);
    assert.equal(G.isPowerCard(g.discardPile[0]), false);
    assert.equal(g.deck.length + g.discardPile.length + g.players.reduce((t, p) => t + p.hand.length, 0), 52);
  }
  const a = G.createNewGame(3, Difficulty.Medium, GameMode.VsBot, undefined, 'same');
  const b = G.createNewGame(3, Difficulty.Medium, GameMode.VsBot, undefined, 'same');
  assert.deepEqual(a.discardPile, b.discardPile, 'the Daily Deck stays the same for everyone');
});
test('house rule: no finishing on a power card', () => {
  const rules = { noPowerFinish: true };
  const g = table([[c(Rank.Two, S)], filler()], c(Rank.Nine, S));
  assert.equal(G.canPlay(g, g.players[0].hand[0], rules), false);
  assert.equal(G.canPlay(g, g.players[0].hand[0]), true, 'allowed in the standard rules');
  assert.equal(G.getBotDecision(g, rules).action, 'draw');
  const pair = table([[c(Rank.Eight, S), c(Rank.Eight, H), c(Rank.Nine, D)], filler()], c(Rank.Nine, S));
  const a = G.playCard(G.callLastCard(pair), 'S-8-t', rules);
  assert.deepEqual(a.chain, { rank: Rank.Eight }, 'the 8 may still go while it is not the last card');
  const plain = table([[c(Rank.Eight, S), c(Rank.Eight, H)], filler()], c(Rank.Nine, S));
  assert.equal(G.playCard(G.callLastCard(plain), 'S-8-t', rules).chain, null, 'nothing to add when the last card is a power card');
});
test('house rule: a 7 run plays the rest of the suit, and only the last card counts', () => {
  const rules = { sevenRun: true };
  const g = table([[c(Rank.Seven, H), c(Rank.Two, H), c(Rank.Four, H), c(Rank.Nine, C), c(Rank.Ten, C)], filler(), filler()], c(Rank.Nine, H));
  const a = G.playCard(g, 'H-7-t', rules);
  assert.deepEqual(a.chain, { suit: H });
  assert.equal(G.canPlay(a, c(Rank.Nine, C), rules), false);
  const b = G.playCard(a, 'H-2-t', rules);
  assert.equal(b.pendingPickup, 0, 'the 2 is not the last card yet');
  const endOnTwo = G.drawCard(b, rules);
  assert.equal(endOnTwo.pendingPickup, 2, 'ending the run on the 2 makes it count');
  assert.equal(endOnTwo.currentPlayerIndex, 1);
  const c2 = G.playCard(G.playCard(b, 'H-4-t', rules), 'H-4-t', rules);
  assert.equal(c2.pendingPickup, 0, 'ending on the 4: the 2 had no effect');
  assert.equal(c2.currentPlayerIndex, 1);
  const off = G.playCard(g, 'H-7-t');
  assert.equal(off.chain, null, 'off in the standard rules');
});
test('Wild Card is refused while you face an 8 or are adding cards', () => {
  assert.equal(G.startWildCard(table([filler(), filler()], c(Rank.Eight, S), { pendingSkip: true })), null);
  assert.equal(G.startWildCard(table([filler(), filler()], c(Rank.Five, S), { chain: { rank: Rank.Five } })), null);
});
test('Hard bot attacks when the next player is close to winning, whoever they are', () => {
  const g = table([[c(Rank.Two, S), c(Rank.Five, S), c(Rank.Nine, H)], [c(Rank.Three, H), c(Rank.Four, C)], filler()], c(Rank.Nine, S), { difficulty: Difficulty.Hard });
  g.players.forEach(p => { p.isBot = true; });
  assert.equal(G.getBotDecision(g).cardId, 'S-2-t');
});
test('online rooms show the skip, the extra cards and the Last card call', () => {
  const room = R.newRoom('NEW', 0);
  R.join(room, 'host', 'Host');
  R.start(room, 'host', 2, 'medium', 0);
  room.game.players[0].hand = [c(Rank.Eight, S), c(Rank.Eight, H), c(Rank.Five, D)];
  room.game.discardPile = [c(Rank.Nine, S)];
  room.game.currentPlayerIndex = 0;
  assert.equal(R.act(room, 'host', { t: 'play', cardId: 'S-8-t' }, 0).ok, true);
  assert.deepEqual(R.view(room, 'host').game.chain, { rank: Rank.Eight });
  assert.equal(R.act(room, 'host', { t: 'play', cardId: 'D-5-t' }, 0).ok, false, 'only another 8 while adding');
  assert.equal(R.act(room, 'host', { t: 'call' }, 0).ok, true);
  assert.equal(R.act(room, 'host', { t: 'call' }, 0).ok, false);
  assert.equal(R.act(room, 'host', { t: 'play', cardId: 'H-8-t' }, 0).ok, true);
  const v = R.view(room, 'host');
  assert.equal(v.game.current, 1);
  assert.equal(v.game.pendingSkip, true);
  assert.equal(v.game.chain, null);
  assert.equal(v.seats[0].handCount, 1, 'called in time: no penalty');
});

console.log(`rules self-test: ${n} checks passed, ${games} full games played without an illegal move`);
