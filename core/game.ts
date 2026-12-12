// core/game.ts
import { Card, Suit, Rank, Player, GameState, Difficulty, GameMode, PlayChain } from './types';

// --- HELPER FUNCTIONS ---

export const createDeck = (): Card[] => {
  const deck: Card[] = [];
  const suits = Object.values(Suit);
  const ranks = Object.values(Rank);

  for (const suit of suits) {
    for (const rank of ranks) {
      deck.push({
        id: `${suit}-${rank}`,
        suit: suit,
        rank: rank,
      });
    }
  }
  return deck;
};

const hashSeed = (str: string): number => {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return h >>> 0;
};

const createSeededRng = (seed: string): (() => number) => {
  let a = hashSeed(seed) || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

export const shuffleDeck = (deck: Card[], rng: () => number = Math.random): Card[] => {
  const newDeck = [...deck];
  for (let i = newDeck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [newDeck[i], newDeck[j]] = [newDeck[j], newDeck[i]];
  }
  return newDeck;
};

const getSuitValue = (suit: Suit): number => {
  switch (suit) {
    case Suit.Hearts: return 1;
    case Suit.Diamonds: return 2;
    case Suit.Clubs: return 3;
    case Suit.Spades: return 4;
  }
};

const getRankValue = (rank: Rank): number => {
  const values: Record<Rank, number> = {
    [Rank.Two]: 2, [Rank.Three]: 3, [Rank.Four]: 4, [Rank.Five]: 5,
    [Rank.Six]: 6, [Rank.Seven]: 7, [Rank.Eight]: 8, [Rank.Nine]: 9,
    [Rank.Ten]: 10, [Rank.Jack]: 11, [Rank.Queen]: 12, [Rank.King]: 13,
    [Rank.Ace]: 14
  };
  return values[rank];
};

export const sortHand = (hand: Card[]): Card[] => {
  return [...hand].sort((a, b) => {
    if (a.suit !== b.suit) {
      return getSuitValue(a.suit) - getSuitValue(b.suit);
    }
    return getRankValue(a.rank) - getRankValue(b.rank);
  });
};

const isBlackJack = (card: Card): boolean => {
  return card.rank === Rank.Jack && (card.suit === Suit.Spades || card.suit === Suit.Clubs);
};

const isRedJack = (card: Card): boolean => {
  return card.rank === Rank.Jack && (card.suit === Suit.Hearts || card.suit === Suit.Diamonds);
};

const isTwo = (card: Card): boolean => {
  return card.rank === Rank.Two;
};

/** Whether a card has a power under these rules (no rules = the standard rules). */
export const isPowerCard = (card: Card, rules?: GameRuleFlags): boolean => {
  switch (card.rank) {
    case Rank.Two: return rules?.enableAttack2 !== false;
    case Rank.Seven: return rules?.sevenRun === true;
    case Rank.Eight: return rules?.enableSkip !== false;
    case Rank.Jack: return rules?.enableBlackJack !== false;
    case Rank.Queen: return rules?.enableQueenCover !== false;
    case Rank.King: return rules?.enableReverse !== false;
    case Rank.Ace: return rules?.enableAceSuit !== false;
    default: return false;
  }
};

// --- TURN MANAGEMENT ---

const advanceTurn = (state: GameState, steps: number = 1) => {
  const numPlayers = state.players.length;
  let nextIndex = state.currentPlayerIndex + (state.direction * steps);
  nextIndex = ((nextIndex % numPlayers) + numPlayers) % numPlayers;
  state.currentPlayerIndex = nextIndex;
};

// Passes the turn on, unless Double Time keeps it. An attack or a skip has to land on an
// opponent first, so the extra turn then waits for the holder's next go.
const passTurn = (state: GameState, steps: number = 1) => {
  const mover = state.players[state.currentPlayerIndex];
  if (state.extraTurnFor === mover.id && steps === 1 && state.pendingPickup === 0 && !state.pendingSkip) {
    state.extraTurnFor = null;
    state.lastAction += ' ⏩ Double Time: go again!';
    return;
  }
  advanceTurn(state, steps);
};

// --- GAME ACTIONS ---

const BOT_AVATARS = ['🐯', '🐼', '🦊', '🐨', '🦁', '🐸', '🦄', '🐙'];
const HUMAN_AVATAR = '😎';

export const createNewGame = (
  numPlayers: number = 4,
  difficulty: Difficulty = Difficulty.Medium,
  gameMode: GameMode = GameMode.VsBot,
  playerNames?: string[],
  seed?: string
): GameState => {
  if (numPlayers < 2) numPlayers = 2;
  if (numPlayers > 4) numPlayers = 4;

  const rng = seed ? createSeededRng(seed) : Math.random;
  let deck = createDeck();
  deck = shuffleDeck(deck, rng);

  const players: Player[] = [];
  const handSize = 7;

  // Shuffle avatars for this game
  const shuffledAvatars = [...BOT_AVATARS].sort(() => rng() - 0.5);

  for (let i = 0; i < numPlayers; i++) {
    // In local multiplayer, all players are human
    const isBot = gameMode === GameMode.VsBot ? i > 0 : false;
    let hand = deck.splice(0, handSize);

    // Sort hand for first player (or all players in local multiplayer)
    if (i === 0 || gameMode === GameMode.LocalMultiplayer) {
      hand = sortHand(hand);
    }

    const defaultName = isBot ? `Bot ${i}` : (i === 0 ? 'You' : `Player ${i + 1}`);

    players.push({
      id: isBot ? `bot-${i}` : `player-${i}`,
      name: playerNames?.[i] || defaultName,
      avatar: isBot ? shuffledAvatars[i] : (i === 0 ? HUMAN_AVATAR : shuffledAvatars[i]),
      isBot,
      hand,
    });
  }

  // As in the street game, a power card turned up to start goes back under the deck and the next
  // card is turned instead, until a plain card shows.
  let startCard = deck.pop();
  for (let tries = 0; startCard && isPowerCard(startCard) && tries < deck.length; tries++) {
    deck.unshift(startCard);
    startCard = deck.pop();
  }
  if (!startCard) throw new Error("Deck error");

  const discardPile = [startCard];

  return {
    deck,
    discardPile,
    players,
    currentPlayerIndex: 0,
    direction: 1,
    winnerId: null,
    pendingPickup: 0,
    lastAction: "Game Started! Have fun!",
    difficulty,
    gameMode,

    // Power-up states
    pendingSuitChoice: false,
    chosenSuit: null,
    peekingCard: null,
    peekingPlayerId: null,
    pendingSwap: false,
    coverRequired: false,

    // Tournament
    tournamentConfig: null,

    // Local multiplayer
    showPassScreen: gameMode === GameMode.LocalMultiplayer,
    nextPlayerName: players[0]?.name || '',

    // Undo support
    previousState: null,
    canUndo: false,
  };
};

export interface GameRuleFlags {
  enableAttack2?: boolean;     // 2s make the next player pick up 2
  enableBlackJack?: boolean;   // Black Jacks make the next player pick up 5
  enableSkip?: boolean;        // 8s: the next player plays an 8 or misses a go
  enableReverse?: boolean;     // Kings reverse the direction of play
  enableQueenCover?: boolean;  // Queens must be covered by the player who played them
  enableStacking?: boolean;    // Attack cards can be answered
  enableAceSuit?: boolean;     // Aces go on anything and name the next suit
  multiPlay?: boolean;         // Play more cards of the same rank in the same go
  lastCardCall?: boolean;      // Going down to one card without calling "Last card!" costs 2
  noPowerFinish?: boolean;     // Your last card can't be a power card (off unless chosen)
  sevenRun?: boolean;          // A 7 lets you also play the rest of its suit (off unless chosen)
  /** How a Queen is covered: a card of the Queen's suit (default) or any card. */
  queenCover?: 'suit' | 'any';
  /** What answers a 2: another 2 (default), or another 2 or a Black / Red Jack. */
  twoDefence?: 'two' | 'jack';
  /** What a Red Jack cancels: the whole pick-up (default), or one Black Jack (5 cards). */
  redJack?: 'all' | 'one';
}

// True when `top` is a 2 and a Jack may answer it (the "2 or a Jack" version).
const jackAnswersTwo = (top: Card, rules?: GameRuleFlags): boolean =>
  rules?.twoDefence === 'jack' && isTwo(top);

export const isValidMove = (
  card: Card,
  topDiscard: Card,
  pendingPickup: number,
  chosenSuit: Suit | null = null,
  rules?: GameRuleFlags,
  coverRequired: boolean = false
): boolean => {
  if (pendingPickup > 0) {
    if (rules?.enableStacking === false) {
      return false;
    }
    // Facing a Jack attack: only another Black Jack (stack) or a Red Jack (cancel).
    if (topDiscard.rank === Rank.Jack) {
      return isBlackJack(card) || isRedJack(card);
    }
    // Facing a 2: another 2, or (in the "2 or a Jack" version) any Jack.
    if (jackAnswersTwo(topDiscard, rules) && (isBlackJack(card) || isRedJack(card))) {
      return true;
    }
    return card.rank === topDiscard.rank;
  }
  // An Ace goes on anything (and covers a Queen).
  if (card.rank === Rank.Ace && rules?.enableAceSuit !== false) {
    return true;
  }
  // A Queen the player must cover: in the "any card" version anything goes.
  if (coverRequired && rules?.queenCover === 'any') {
    return true;
  }
  const activeSuit = chosenSuit ?? topDiscard.suit;
  return card.suit === activeSuit || card.rank === topDiscard.rank;
};

/** What decides whether a card can be played now. Both the game state and the online view supply it. */
export interface PlayContext {
  top: Card;
  pendingPickup: number;
  chosenSuit: Suit | null;
  coverRequired: boolean;
  pendingSkip?: boolean;
  chain?: PlayChain | null;
  handSize?: number;            // cards in the mover's hand, for "can't finish on a power card"
  wildStep?: 'discard' | 'play' | null;
}

export const isPlayable = (card: Card, ctx: PlayContext, rules?: GameRuleFlags): boolean => {
  if (rules?.noPowerFinish && ctx.handSize === 1 && isPowerCard(card, rules)) return false;
  if (ctx.wildStep === 'play') return true;
  if (ctx.chain) {
    return ctx.chain.suit ? card.suit === ctx.chain.suit : card.rank === ctx.chain.rank;
  }
  if (ctx.pendingSkip) return card.rank === Rank.Eight;
  return isValidMove(card, ctx.top, ctx.pendingPickup, ctx.chosenSuit, rules, ctx.coverRequired);
};

export const playContext = (state: GameState): PlayContext => ({
  top: state.discardPile[state.discardPile.length - 1],
  pendingPickup: state.pendingPickup,
  chosenSuit: state.chosenSuit,
  coverRequired: state.coverRequired,
  pendingSkip: state.pendingSkip,
  chain: state.chain,
  handSize: state.players[state.currentPlayerIndex]?.hand.length,
  wildStep: state.wildStep,
});

const cloneState = (state: GameState): GameState => {
  return {
    ...state,
    deck: [...state.deck],
    discardPile: [...state.discardPile],
    players: state.players.map(p => ({ ...p, hand: [...p.hand] })),
  };
};

const dropUndo = (state: GameState): void => {
  state.canUndo = false;
  state.previousState = null;
};

const shownName = (player: Player): string => (player.name === 'You' ? 'You' : player.name);

// Draws up to `count` cards for `player`, reshuffling the discards (all but the top card) when the
// deck runs out. Returns how many were drawn.
const drawInto = (state: GameState, player: Player, count: number): number => {
  let drawn = 0;
  for (let i = 0; i < count; i++) {
    if (state.deck.length === 0) {
      if (state.discardPile.length <= 1) break; // no cards left anywhere
      const topCard = state.discardPile.pop()!;
      state.deck = shuffleDeck(state.discardPile);
      state.discardPile = [topCard];
    }
    const newCard = state.deck.pop();
    if (newCard) {
      player.hand.push(newCard);
      drawn++;
    }
  }
  if (!player.isBot) player.hand = sortHand(player.hand);
  return drawn;
};

/** "Last card!": call it before you play down to one card, or pick up 2 at the end of your go. */
export const callLastCard = (currentState: GameState): GameState | null => {
  const player = currentState.players[currentState.currentPlayerIndex];
  if (currentState.winnerId || currentState.lastCardCall === player.id) return null;
  return { ...currentState, lastCardCall: player.id, lastAction: `📣 ${shownName(player)}: Last card!` };
};

// Bots call "Last card!" for themselves. Easy bots forget now and then.
const botCalls = (state: GameState): boolean =>
  !(state.difficulty === Difficulty.Easy && Math.random() < 0.25);

// Ends the mover's go after a play: going down to one card without calling "Last card!" costs 2 cards.
const endTurn = (state: GameState, rules?: GameRuleFlags) => {
  const mover = state.players[state.currentPlayerIndex];
  if (rules?.lastCardCall !== false && mover.hand.length === 1) {
    const called = state.lastCardCall === mover.id || (mover.isBot && botCalls(state));
    if (called) {
      if (mover.isBot) state.lastAction += ` 📣 ${mover.name}: Last card!`;
    } else {
      const n = drawInto(state, mover, 2);
      state.lastAction += mover.name === 'You'
        ? ` 📣 You forgot to call Last card: pick up ${n}!`
        : ` 📣 ${mover.name} forgot to call Last card: picks up ${n}!`;
    }
  }
  state.lastCardCall = null;
  passTurn(state);
};

// The immediate effect of one card: pick-ups, a Red Jack's cancel, a King's reverse.
// Returns the line shown on the table.
const applyPower = (state: GameState, card: Card, prevTop: Card | undefined, player: Player, rules?: GameRuleFlags): string => {
  const facingJacks = state.pendingPickup > 0 && !!prevTop
    && (prevTop.rank === Rank.Jack || jackAnswersTwo(prevTop, rules));
  if (isTwo(card) && rules?.enableAttack2 !== false) {
    state.pendingPickup += 2;
    return state.pendingPickup > 2 ? `💥 +2! Pick up ${state.pendingPickup}!` : '💥 +2 Cards Attack!';
  }
  if (isBlackJack(card) && rules?.enableBlackJack !== false) {
    state.pendingPickup += 5;
    return state.pendingPickup > 5 ? `🔥 Black Jack! Pick up ${state.pendingPickup}!` : '🔥 +5 Cards MEGA Attack!';
  }
  if (isRedJack(card) && facingJacks) {
    state.pendingPickup = rules?.redJack === 'one' ? Math.max(0, state.pendingPickup - 5) : 0;
    return state.pendingPickup > 0
      ? `🛡️ RED JACK! ${shownName(player)} cancelled 5 — still ${state.pendingPickup} to pick up!`
      : `🛡️ RED JACK! ${shownName(player)} canceled the Black Jack!`;
  }
  if (card.rank === Rank.King && rules?.enableReverse !== false) {
    if (state.players.length > 2) {
      state.direction = (state.direction * -1) as 1 | -1;
      return '↩️ Reverse!';
    }
    return '↩️ Reverse! (2 players: go again)';
  }
  return `${shownName(player)} played ${card.rank}${card.suit}`;
};

// Whether the player may keep playing after `card`: more of the same rank, or the rest of a 7's suit.
const nextChain = (current: PlayChain | null | undefined, card: Card, hand: Card[], rules?: GameRuleFlags): PlayChain | null => {
  if (hand.length === 0) return null;
  // Your last card can't be a power card: then there's nothing left you could add.
  if (rules?.noPowerFinish && hand.length === 1 && isPowerCard(hand[0], rules)) return null;
  if (current?.suit) return hand.some(c => c.suit === current.suit) ? current : null;
  if (!current && rules?.sevenRun && card.rank === Rank.Seven && hand.some(c => c.suit === card.suit)) {
    return { suit: card.suit };
  }
  if (rules?.multiPlay === false) return null;
  if (card.rank === Rank.Queen && rules?.enableQueenCover !== false) return null; // another Queen already covers her
  return hand.some(c => c.rank === card.rank) ? { rank: card.rank } : null;
};

// The player has finished playing cards: the top card decides what happens next.
const finishPlay = (state: GameState, rules?: GameRuleFlags) => {
  const player = state.players[state.currentPlayerIndex];
  const top = state.discardPile[state.discardPile.length - 1];
  // In a 7 run only the last card's power counts.
  if (state.chain?.suit) {
    state.lastAction = applyPower(state, top, state.discardPile[state.discardPile.length - 2], player, rules);
  }
  state.chain = null;

  if (top.rank === Rank.Queen && rules?.enableQueenCover !== false) {
    // QUEEN = must be covered: the same player plays again, or picks up one card.
    state.coverRequired = true;
    state.lastAction = rules?.queenCover === 'any'
      ? '👑 Queen! Cover it with any card, or pick up one.'
      : `👑 Queen! Cover it with a ${top.suit} (or a Queen), or pick up one.`;
    return;
  }
  if (top.rank === Rank.Ace && rules?.enableAceSuit !== false) {
    // ACE = name the next suit. The go ends once the suit is chosen.
    state.pendingSuitChoice = true;
    state.lastAction = `🅰️ Ace! ${shownName(player)} ${player.name === 'You' ? 'choose' : 'chooses'} a suit…`;
    return;
  }
  if (top.rank === Rank.King && rules?.enableReverse !== false && state.players.length === 2) {
    return; // with two players a reverse hands the turn straight back
  }
  if (top.rank === Rank.Eight && rules?.enableSkip !== false) {
    // 8 = the next player plays an 8 (passing it on) or misses their go.
    state.pendingSkip = true;
    state.lastAction = '🚫 Miss a go! Next player: play an 8 or miss your turn.';
  }
  endTurn(state, rules);
};

export const playCard = (currentState: GameState, cardId: string, rules?: GameRuleFlags): GameState => {
  if (currentState.winnerId || currentState.pendingSuitChoice) return currentState;

  const state = cloneState(currentState);
  const player = state.players[state.currentPlayerIndex];

  const cardIndex = player.hand.findIndex(c => c.id === cardId);
  if (cardIndex === -1) return currentState;

  const card = player.hand[cardIndex];
  const prevTop = state.discardPile[state.discardPile.length - 1];

  player.hand.splice(cardIndex, 1);
  state.discardPile.push(card);

  // Playing any card covers a Queen, answers a skip, and clears a named suit or Wild Card.
  state.chosenSuit = null;
  state.coverRequired = false;
  state.pendingSkip = false;
  state.wildStep = null;
  state.peekingCard = null;
  state.peekingPlayerId = null;

  // WIN CONDITION
  if (player.hand.length === 0) {
    state.winnerId = player.id;
    state.chain = null;
    state.lastAction = player.name === 'You' ? 'You win! 🎉' : `${player.name} wins! 🎉`;
    dropUndo(state);
    return state;
  }

  // --- SPECIAL CARD EFFECTS ---
  const inSevenRun = !!state.chain?.suit;
  state.lastAction = inSevenRun
    ? `7 run: ${shownName(player)} played ${card.rank}${card.suit}`
    : applyPower(state, card, prevTop, player, rules);

  const chain = nextChain(state.chain, card, player.hand, rules);
  if (chain) {
    state.chain = chain; // same player carries on, or taps Done
  } else {
    finishPlay(state, rules);
  }

  // A move can only be undone while it is still the same player's go.
  if (state.currentPlayerIndex !== currentState.currentPlayerIndex) dropUndo(state);

  return state;
};

/**
 * The deck button. Normally: draw a card (or the whole pick-up) and end your go. While you are adding
 * more cards it means Done; facing an 8 with none to play it means you miss your go.
 */
export const drawCard = (currentState: GameState, rules?: GameRuleFlags): GameState => {
  if (currentState.winnerId || currentState.pendingSuitChoice) return currentState;

  const state = cloneState(currentState);
  const player = state.players[state.currentPlayerIndex];

  if (state.chain) {
    finishPlay(state, rules);
    if (state.currentPlayerIndex !== currentState.currentPlayerIndex) dropUndo(state);
    return state;
  }

  if (state.pendingSkip) {
    state.pendingSkip = false;
    state.lastCardCall = null;
    state.lastAction = `🚫 ${shownName(player)} ${player.name === 'You' ? 'miss' : 'misses'} a go`;
    passTurn(state);
    dropUndo(state);
    return state;
  }

  // If there's a penalty (pendingPickup > 0), they draw that many. Otherwise, they draw 1 card.
  const countToDraw = state.pendingPickup > 0 ? state.pendingPickup : 1;
  const wasCoveringQueen = state.coverRequired;
  const actuallyDrawn = drawInto(state, player, countToDraw);

  if (state.pendingPickup > 0) {
    state.lastAction = `${player.name} had to pick up ${actuallyDrawn}! 😅`;
  } else if (wasCoveringQueen) {
    state.lastAction = `${player.name} couldn't cover the Queen and picked up a card`;
  } else {
    state.lastAction = `${player.name} drew a card`;
  }

  // Clear penalty and advance turn
  state.pendingPickup = 0;
  state.coverRequired = false;
  state.wildStep = null;
  state.lastCardCall = null;
  passTurn(state);
  dropUndo(state); // drawing shows you a new card and ends your go: never undoable

  return state;
};

// --- BOT DECISION LOGIC ---

export const getBotDecision = (state: GameState, rules?: GameRuleFlags): { action: 'play' | 'draw', cardId?: string } => {
  const bot = state.players[state.currentPlayerIndex];
  const pending = state.pendingPickup;
  const difficulty = state.difficulty;

  // 1. Get all legal moves
  const validMoves = bot.hand.filter(card => canPlay(state, card, rules));

  // If we can't play, we draw (or end the go / miss it)
  if (validMoves.length === 0) {
    return { action: 'draw' };
  }

  // --- EASY MODE: Random play with occasional "mistakes" ---
  if (difficulty === Difficulty.Easy) {
    // 30% chance to just draw even if they could play (simulates mistakes)
    if (pending === 0 && !state.chain && Math.random() < 0.3) {
      return { action: 'draw' };
    }
    // Pick a random valid card
    const randomIndex = Math.floor(Math.random() * validMoves.length);
    return { action: 'play', cardId: validMoves[randomIndex].id };
  }

  const suitCounts: Record<string, number> = {};
  for (const card of bot.hand) {
    suitCounts[card.suit] = (suitCounts[card.suit] || 0) + 1;
  }
  const isAttack = (c: Card) => isTwo(c) || isBlackJack(c);
  // An Ace goes on anything, so it is kept for when nothing else fits.
  const isAce = (c: Card) => c.rank === Rank.Ace && rules?.enableAceSuit !== false && !state.chain;

  // --- HARD MODE: Strategic play ---
  if (difficulty === Difficulty.Hard) {
    // Attacks land on the next player, so watch how close they are to winning.
    const n = state.players.length;
    const next = state.players[(((state.currentPlayerIndex + state.direction) % n) + n) % n];
    const shouldAttack = next.hand.length <= 3;

    validMoves.sort((a, b) => {
      if (isAce(a) !== isAce(b)) return isAce(a) ? 1 : -1;
      const isAttackA = isAttack(a);
      const isAttackB = isAttack(b);

      if (shouldAttack) {
        // Prioritize attacks when the next player is close to winning
        if (isAttackA && !isAttackB) return -1;
        if (!isAttackA && isAttackB) return 1;
      } else {
        // SAVE attack cards for later - deprioritize them
        if (isAttackA && !isAttackB) return 1;
        if (!isAttackA && isAttackB) return -1;
      }

      // Play cards from suits we have fewer of (harder to match later)
      const countA = suitCounts[a.suit] || 0;
      const countB = suitCounts[b.suit] || 0;
      return countA - countB; // Play from smaller suits first
    });

    return { action: 'play', cardId: validMoves[0].id };
  }

  // --- MEDIUM MODE (default): Balanced play ---
  validMoves.sort((a, b) => {
    if (isAce(a) !== isAce(b)) return isAce(a) ? 1 : -1;
    // Prioritize attack cards
    const isAttackA = isAttack(a);
    const isAttackB = isAttack(b);
    if (isAttackA && !isAttackB) return -1;
    if (!isAttackA && isAttackB) return 1;

    // Shed suits we have many of
    const countA = suitCounts[a.suit] || 0;
    const countB = suitCounts[b.suit] || 0;
    return countB - countA;
  });

  return { action: 'play', cardId: validMoves[0].id };
};

export const performBotTurn = (currentState: GameState, rules?: GameRuleFlags): GameState => {
  if (currentState.winnerId) return currentState;
  if (currentState.pendingSuitChoice) return botChooseSuit(currentState, rules);
  const decision = getBotDecision(currentState, rules);

  if (decision.action === 'play' && decision.cardId) {
    return playCard(currentState, decision.cardId, rules);
  } else {
    return drawCard(currentState, rules);
  }

};

// --- SHOP POWER-UPS ---
// Each returns the new state, or null when it can't be used now (so the item isn't spent).

/** Whether `card` may be played now: the card rules plus extra cards, an 8 to answer, and a Wild Card's free play. */
export const canPlay = (state: GameState, card: Card, rules?: GameRuleFlags): boolean =>
  isPlayable(card, playContext(state), rules);

/** Double Time: take another turn after this one. */
export const startDoubleTime = (currentState: GameState): GameState | null => {
  const player = currentState.players[currentState.currentPlayerIndex];
  if (currentState.winnerId || currentState.extraTurnFor === player.id) return null;
  const state = cloneState(currentState);
  state.extraTurnFor = player.id;
  state.lastAction = '⏩ Double Time! You get another turn after this one.';
  dropUndo(state);
  return state;
};

/** Wild Card: throw away any card, then play any card. It can't be used to dodge an attack or a skip. */
export const startWildCard = (currentState: GameState): GameState | null => {
  if (currentState.winnerId || currentState.wildStep || currentState.pendingPickup > 0
    || currentState.pendingSkip || currentState.chain || currentState.pendingSuitChoice) return null;
  const state = cloneState(currentState);
  state.wildStep = 'discard';
  state.lastAction = '🃏 Wild Card! Pick any card to throw away.';
  dropUndo(state);
  return state;
};

/** The thrown-away card goes under the top card and has no effect. Throwing away your last card wins. */
export const wildDiscard = (currentState: GameState, cardId: string): GameState | null => {
  if (currentState.winnerId || currentState.wildStep !== 'discard') return null;
  const state = cloneState(currentState);
  const player = state.players[state.currentPlayerIndex];
  const index = player.hand.findIndex(c => c.id === cardId);
  if (index === -1) return null;
  const [card] = player.hand.splice(index, 1);
  state.discardPile.splice(state.discardPile.length - 1, 0, card);
  if (player.hand.length === 0) {
    state.winnerId = player.id;
    state.wildStep = null;
    state.lastAction = player.name === 'You' ? 'You win! 🎉' : `${player.name} wins! 🎉`;
  } else {
    state.wildStep = 'play';
    state.lastAction = `🃏 Threw away ${card.rank}${card.suit}. Now play any card.`;
  }
  dropUndo(state);
  return state;
};

/**
 * Confusion: the opponent closest to winning trades their whole hand for the same number of new
 * cards. The new ones are dealt before the old ones go back, so none can come straight back.
 */
export const confuseOpponent = (currentState: GameState, rng: () => number = Math.random): GameState | null => {
  if (currentState.winnerId) return null;
  const mover = currentState.players[currentState.currentPlayerIndex];
  const state = cloneState(currentState);
  const opponents = state.players.filter(p => p.id !== mover.id && p.hand.length > 0);
  if (opponents.length === 0) return null;
  const target = opponents.reduce((fewest, p) => (p.hand.length < fewest.hand.length ? p : fewest));
  const count = target.hand.length;

  if (state.deck.length < count) {
    // Reshuffle everything under the top card back into the deck
    if (state.deck.length + state.discardPile.length - 1 < count) return null;
    const topCard = state.discardPile.pop()!;
    state.deck = shuffleDeck([...state.deck, ...state.discardPile], rng);
    state.discardPile = [topCard];
  }

  const oldHand = target.hand;
  target.hand = state.deck.splice(state.deck.length - count, count);
  if (!target.isBot) target.hand = sortHand(target.hand);
  state.deck = shuffleDeck([...state.deck, ...oldHand], rng);
  state.lastAction = `🌀 Confusion! ${target.name} got ${count} new card${count === 1 ? '' : 's'}.`;
  dropUndo(state);
  return state;
};

// --- POWER-UP CARD ACTIONS ---

// Ace: name the next suit, which ends the go
export const chooseSuit = (currentState: GameState, suit: Suit, rules?: GameRuleFlags): GameState => {
  if (!currentState.pendingSuitChoice) return currentState;

  const state = cloneState(currentState);
  const player = state.players[state.currentPlayerIndex];
  state.chosenSuit = suit;
  state.pendingSuitChoice = false;
  state.lastAction = `🅰️ ${shownName(player)} changed the suit to ${suit}!`;

  endTurn(state, rules);
  if (state.currentPlayerIndex !== currentState.currentPlayerIndex) dropUndo(state);

  return state;
};

// King: Swap hands with chosen player
export const swapWith = (currentState: GameState, targetPlayerId: string): GameState => {
  if (!currentState.pendingSwap) return currentState;

  const state = cloneState(currentState);
  const currentPlayer = state.players[state.currentPlayerIndex];
  const targetPlayer = state.players.find(p => p.id === targetPlayerId);

  if (!targetPlayer) return currentState;

  // Swap hands
  const tempHand = [...currentPlayer.hand];
  currentPlayer.hand = [...targetPlayer.hand];
  targetPlayer.hand = tempHand;

  state.pendingSwap = false;
  state.lastAction = `🤴 ${currentPlayer.name} swapped with ${targetPlayer.name}!`;

  // Advance turn
  advanceTurn(state, 1);

  return state;
};

// Clear the peek state (after showing for a few seconds)
export const clearPeek = (currentState: GameState): GameState => {
  const state = cloneState(currentState);
  state.peekingCard = null;
  state.peekingPlayerId = null;
  return state;
};

// Clear pass screen for local multiplayer
export const confirmPassScreen = (currentState: GameState): GameState => {
  const state = cloneState(currentState);
  state.showPassScreen = false;
  return state;
};

// Show pass screen (after turn ends in local multiplayer)
export const triggerPassScreen = (currentState: GameState): GameState => {
  const state = cloneState(currentState);
  const nextPlayer = state.players[state.currentPlayerIndex];
  state.showPassScreen = true;
  state.nextPlayerName = nextPlayer.name;
  return state;
};

// Bot names a suit after its Ace
export const botChooseSuit = (currentState: GameState, rules?: GameRuleFlags): GameState => {
  const bot = currentState.players[currentState.currentPlayerIndex];

  // Bot chooses the suit they have the most of
  const suitCounts: Record<string, number> = {};
  for (const card of bot.hand) {
    suitCounts[card.suit] = (suitCounts[card.suit] || 0) + 1;
  }

  let bestSuit = Suit.Hearts;
  let maxCount = 0;
  for (const [suit, count] of Object.entries(suitCounts)) {
    if (count > maxCount) {
      maxCount = count;
      bestSuit = suit as Suit;
    }
  }

  return chooseSuit(currentState, bestSuit, rules);
};

// Bot makes swap choice (for King)
export const botChooseSwap = (currentState: GameState): GameState => {
  const bot = currentState.players[currentState.currentPlayerIndex];

  // Bot swaps with the player who has the fewest cards
  const others = currentState.players.filter(p => p.id !== bot.id);
  const target = others.reduce((min, p) => p.hand.length < min.hand.length ? p : min, others[0]);

  return swapWith(currentState, target.id);
};

// --- UNDO FUNCTIONALITY ---

// Store state before a player action (call this before playCard or drawCard for human players)
export const saveStateForUndo = (currentState: GameState): GameState => {
  const state = cloneState(currentState);
  // Don't chain previous states - only keep one level of undo
  state.previousState = { ...cloneState(currentState), previousState: null, canUndo: false };
  state.canUndo = true;
  return state;
};

// Undo the last player action
export const undoLastMove = (currentState: GameState): GameState | null => {
  if (!currentState.canUndo || !currentState.previousState) {
    return null;
  }

  // Return the previous state with undo disabled
  const restoredState = cloneState(currentState.previousState);
  restoredState.canUndo = false;
  restoredState.previousState = null;
  restoredState.lastAction = "↩️ Move undone!";

  return restoredState;
};
