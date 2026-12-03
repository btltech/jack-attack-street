// core/game.ts
import { Card, Suit, Rank, Player, GameState, Difficulty, GameMode } from './types';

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

// --- TURN MANAGEMENT ---

const advanceTurn = (state: GameState, steps: number = 1) => {
  const numPlayers = state.players.length;
  let nextIndex = state.currentPlayerIndex + (state.direction * steps);
  nextIndex = ((nextIndex % numPlayers) + numPlayers) % numPlayers;
  state.currentPlayerIndex = nextIndex;
};

// Passes the turn on, unless Double Time keeps it. An attack, or a skip with 3+ players, has to
// land on an opponent first, so the extra turn then waits for the holder's next go.
const passTurn = (state: GameState, steps: number = 1) => {
  const mover = state.players[state.currentPlayerIndex];
  if (state.extraTurnFor === mover.id && steps === 1 && state.pendingPickup === 0) {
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

  const startCard = deck.pop();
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
  enableSkip?: boolean;        // 8s: the next player misses a go
  enableReverse?: boolean;     // Kings reverse the direction of play
  enableQueenCover?: boolean;  // Queens must be covered by the player who played them
  enableStacking?: boolean;    // Attack cards can be answered
  /** How a Queen is covered: a card of the Queen's suit (default) or any card. */
  queenCover?: 'suit' | 'any';
  /** What answers a 2: another 2 (default), or another 2 or a Black / Red Jack. */
  twoDefence?: 'two' | 'jack';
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
    // Facing a Black Jack: only another Black Jack (stack) or a Red Jack (cancel).
    if (isBlackJack(topDiscard)) {
      return isBlackJack(card) || isRedJack(card);
    }
    // Facing a 2: another 2, or (in the "2 or a Jack" version) any Jack.
    if (jackAnswersTwo(topDiscard, rules) && (isBlackJack(card) || isRedJack(card))) {
      return true;
    }
    return card.rank === topDiscard.rank;
  }
  // A Queen the player must cover: in the "any card" version anything goes.
  if (coverRequired && rules?.queenCover === 'any') {
    return true;
  }
  const activeSuit = chosenSuit ?? topDiscard.suit;
  return card.suit === activeSuit || card.rank === topDiscard.rank;
};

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

export const playCard = (currentState: GameState, cardId: string, rules?: GameRuleFlags): GameState => {
  if (currentState.winnerId) return currentState;

  const state = cloneState(currentState);
  const player = state.players[state.currentPlayerIndex];

  const cardIndex = player.hand.findIndex(c => c.id === cardId);
  if (cardIndex === -1) return currentState;

  const card = player.hand[cardIndex];
  const prevTop = state.discardPile[state.discardPile.length - 1];
  // A Red Jack cancels a Black Jack attack (and a 2 in the "2 or a Jack" version).
  const wasFacingBlackJack = state.pendingPickup > 0 && prevTop
    && (isBlackJack(prevTop) || jackAnswersTwo(prevTop, rules));

  player.hand.splice(cardIndex, 1);
  state.discardPile.push(card);

  // Clear previous wild suit / peek overlay once a new card is played.
  // Playing any card also covers a Queen that was waiting for it.
  state.chosenSuit = null;
  state.coverRequired = false;
  state.wildStep = null;
  state.peekingCard = null;
  state.peekingPlayerId = null;

  let actionText = `${player.name} played ${card.rank}${card.suit}`;

  // WIN CONDITION
  if (player.hand.length === 0) {
    state.winnerId = player.id;
    state.lastAction = player.name === 'You' ? 'You win! 🎉' : `${player.name} wins! 🎉`;
    dropUndo(state);
    return state;
  }

  // --- SPECIAL CARD EFFECTS ---
  let stepsToAdvance = 1;

  if (isTwo(card) && rules?.enableAttack2 !== false) {
    state.pendingPickup += 2;
    actionText = "💥 +2 Cards Attack!";
  } else if (isBlackJack(card) && rules?.enableBlackJack !== false) {
    state.pendingPickup += 5;
    actionText = "🔥 +5 Cards MEGA Attack!";
  } else if (isRedJack(card) && wasFacingBlackJack) {
    state.pendingPickup = 0;
    actionText = `🛡️ RED JACK! ${player.name} canceled the Black Jack!`;
  } else if (card.rank === Rank.Eight && rules?.enableSkip !== false) {
    actionText = "🚫 SKIP!";
    if (state.players.length === 2) {
      stepsToAdvance = 0;
    } else {
      stepsToAdvance = 2;
    }
  } else if (card.rank === Rank.King && rules?.enableReverse !== false) {
    // KING = REVERSE the direction of play
    actionText = "↩️ Reverse!";
    if (state.players.length === 2) {
      // With two players, reversing hands the turn straight back.
      stepsToAdvance = 0;
    } else {
      state.direction *= -1;
    }
  } else if (card.rank === Rank.Queen && rules?.enableQueenCover !== false) {
    // QUEEN = must be covered: the same player plays again, or picks up one card.
    state.coverRequired = true;
    actionText = rules?.queenCover === 'any'
      ? "👑 Queen! Cover it with any card, or pick up one."
      : `👑 Queen! Cover it with a ${card.suit} (or a Queen), or pick up one.`;
    stepsToAdvance = 0;
  }

  state.lastAction = actionText;

  if (stepsToAdvance > 0) {
    passTurn(state, stepsToAdvance);
  }
  // A move can only be undone while it is still the same player's go (after a Queen, King or 8).
  if (state.currentPlayerIndex !== currentState.currentPlayerIndex) dropUndo(state);

  return state;
};

export const drawCard = (currentState: GameState): GameState => {
  if (currentState.winnerId) return currentState;

  const state = cloneState(currentState);
  const player = state.players[state.currentPlayerIndex];

  // If there's a penalty (pendingPickup > 0), they draw that many.
  // Otherwise, they draw 1 normal card.
  const countToDraw = state.pendingPickup > 0 ? state.pendingPickup : 1;
  const wasCoveringQueen = state.coverRequired;
  let actuallyDrawn = 0;

  for (let i = 0; i < countToDraw; i++) {
    // 1. Refill deck from discard if empty
    if (state.deck.length === 0) {
      if (state.discardPile.length > 1) {
        // Keep topCard
        const topCard = state.discardPile.pop()!;
        // The rest becomes the new deck
        const newDeck = state.discardPile;
        // Reset discard pile
        state.discardPile = [topCard];
        // Shuffle new deck
        state.deck = shuffleDeck(newDeck);
      } else {
        // No cards left to draw anywhere
        break;
      }
    }

    // 2. Draw card
    const newCard = state.deck.pop();
    if (newCard) {
      player.hand.push(newCard);
      actuallyDrawn++;
    }
  }

  if (!player.isBot) {
    player.hand = sortHand(player.hand);
  }

  // 3. Update Status
  if (state.pendingPickup > 0) {
    state.lastAction = `${player.name} had to pick up ${actuallyDrawn}! 😅`;
  } else if (wasCoveringQueen) {
    state.lastAction = `${player.name} couldn't cover the Queen and picked up a card`;
  } else {
    state.lastAction = `${player.name} drew a card`;
  }

  // 4. Clear penalty and advance turn
  state.pendingPickup = 0;
  state.coverRequired = false;
  state.wildStep = null;
  passTurn(state);
  dropUndo(state); // drawing shows you a new card and ends your go: never undoable

  return state;
};

// --- BOT DECISION LOGIC ---

export const getBotDecision = (state: GameState, rules?: GameRuleFlags): { action: 'play' | 'draw', cardId?: string } => {
  const bot = state.players[state.currentPlayerIndex];
  const topCard = state.discardPile[state.discardPile.length - 1];
  const pending = state.pendingPickup;
  const difficulty = state.difficulty;

  // 1. Get all legal moves
  const validMoves = bot.hand.filter(card => isValidMove(card, topCard, pending, state.chosenSuit, rules, state.coverRequired));

  // If we can't play, we must draw
  if (validMoves.length === 0) {
    return { action: 'draw' };
  }

  // --- EASY MODE: Random play with occasional "mistakes" ---
  if (difficulty === Difficulty.Easy) {
    // 30% chance to just draw even if they could play (simulates mistakes)
    if (pending === 0 && Math.random() < 0.3) {
      return { action: 'draw' };
    }
    // Pick a random valid card
    const randomIndex = Math.floor(Math.random() * validMoves.length);
    return { action: 'play', cardId: validMoves[randomIndex].id };
  }

  // --- HARD MODE: Strategic play ---
  if (difficulty === Difficulty.Hard) {
    // Count cards in human's hand
    const humanPlayer = state.players.find(p => !p.isBot);
    const humanHandSize = humanPlayer?.hand.length || 7;

    // If human is close to winning (3 or fewer cards), prioritize attack cards
    const shouldAttack = humanHandSize <= 3;

    // Analyze hand
    const suitCounts: Record<string, number> = {};
    for (const card of bot.hand) {
      suitCounts[card.suit] = (suitCounts[card.suit] || 0) + 1;
    }

    validMoves.sort((a, b) => {
      const isAttackA = isTwo(a) || isBlackJack(a);
      const isAttackB = isTwo(b) || isBlackJack(b);

      if (shouldAttack) {
        // Prioritize attacks when human is winning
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
  // Analyze Hand: Count how many of each suit we have.
  const suitCounts: Record<string, number> = {};
  for (const card of bot.hand) {
    suitCounts[card.suit] = (suitCounts[card.suit] || 0) + 1;
  }

  // Score the moves to find the best one
  validMoves.sort((a, b) => {
    // Prioritize attack cards
    const isAttackA = isTwo(a) || isBlackJack(a);
    const isAttackB = isTwo(b) || isBlackJack(b);
    if (isAttackA && !isAttackB) return -1;
    if (!isAttackA && isAttackB) return 1;

    // Shed suits we have many of
    const countA = suitCounts[a.suit] || 0;
    const countB = suitCounts[b.suit] || 0;
    return countB - countA;
  });

  return { action: 'play', cardId: validMoves[0].id };
};

export const performBotTurn = (currentState: GameState): GameState => {
  if (currentState.winnerId) return currentState;
  const decision = getBotDecision(currentState);

  if (decision.action === 'play' && decision.cardId) {
    return playCard(currentState, decision.cardId);
  } else {
    return drawCard(currentState);
  }
};

// --- SHOP POWER-UPS ---
// Each returns the new state, or null when it can't be used now (so the item isn't spent).

/** Whether `card` may be played now, including a Wild Card's free play. */
export const canPlay = (state: GameState, card: Card, rules?: GameRuleFlags): boolean =>
  state.wildStep === 'play' ||
  isValidMove(card, state.discardPile[state.discardPile.length - 1], state.pendingPickup, state.chosenSuit, rules, state.coverRequired);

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

/** Wild Card: throw away any card, then play any card. It can't be used to dodge an attack. */
export const startWildCard = (currentState: GameState): GameState | null => {
  if (currentState.winnerId || currentState.wildStep || currentState.pendingPickup > 0) return null;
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

// Queen: Choose the new suit
export const chooseSuit = (currentState: GameState, suit: Suit): GameState => {
  if (!currentState.pendingSuitChoice) return currentState;

  const state = cloneState(currentState);
  state.chosenSuit = suit;
  state.pendingSuitChoice = false;
  state.lastAction = `👑 Changed suit to ${suit}!`;

  // Now advance turn
  passTurn(state);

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

// Bot makes suit choice (for Queen)
export const botChooseSuit = (currentState: GameState): GameState => {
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

  return chooseSuit(currentState, bestSuit);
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
