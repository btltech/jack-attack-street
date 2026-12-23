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

export type CardPower =
  | { kind: 'pickup'; amount: number }
  | { kind: 'cancel' | 'skip' | 'reverse' | 'cover' | 'wild' | 'swap' | 'run' };

export const wildRank = (rules?: GameRuleFlags): Rank => rules?.wildRank ?? Rank.Ace;
export const skipRank = (rules?: GameRuleFlags): Rank => rules?.skipRank ?? Rank.Eight;
export const reverseRank = (rules?: GameRuleFlags): Rank => rules?.reverseRank ?? Rank.King;

/** What a card does under these rules (no rules = the standard rules), or null for a plain card. */
export const cardPower = (card: Card, rules?: GameRuleFlags): CardPower | null => {
  const { rank, suit } = card;
  if (rank === wildRank(rules) && rules?.enableAceSuit !== false) return { kind: 'wild' };
  if (rank === Rank.King && suit === Suit.Hearts && rules?.kingOfHeartsPickUp) return { kind: 'pickup', amount: rules.kingOfHeartsPickUp };
  if (rank === Rank.Ace && suit === Suit.Hearts && rules?.aceOfHeartsPickUp) return { kind: 'pickup', amount: rules.aceOfHeartsPickUp };
  if (rank === Rank.Ace && suit === Suit.Spades && rules?.aceOfHeartsPickUp) return { kind: 'cancel' };
  if (rank === skipRank(rules) && rules?.enableSkip !== false) return { kind: 'skip' };
  if (rank === reverseRank(rules) && rules?.enableReverse !== false) return { kind: 'reverse' };
  if (rank === Rank.Two && rules?.enableAttack2 !== false) return { kind: 'pickup', amount: 2 };
  if (rank === Rank.Four && rules?.fourPickUp) return { kind: 'pickup', amount: 4 };
  if (rank === Rank.Seven && rules?.sevenRun) return { kind: 'run' };
  if (rank === Rank.Jack && rules?.enableBlackJack !== false) {
    return isBlackJack(card) ? { kind: 'pickup', amount: rules?.blackJackPickUp ?? 5 } : { kind: 'cancel' };
  }
  if (rank === Rank.Queen && rules?.enableQueenCover !== false) return { kind: 'cover' };
  if (rank === Rank.Queen && rules?.blackQueenSwap && (suit === Suit.Spades || suit === Suit.Clubs)) return { kind: 'swap' };
  return null;
};

/** Whether a card has a power under these rules (no rules = the standard rules). */
export const isPowerCard = (card: Card, rules?: GameRuleFlags): boolean => cardPower(card, rules) !== null;

/** Whether these rules stop `card` being the last one you play. */
export const cantFinishOn = (card: Card, rules?: GameRuleFlags): boolean =>
  (!!rules?.noPowerFinish && isPowerCard(card, rules)) || !!rules?.noFinishRanks?.includes(card.rank);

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
  // Anyone who owes missed goes is passed over. An attack still lands on the next player.
  while (state.pendingPickup === 0 && !state.pendingSkip) {
    const next = state.players[state.currentPlayerIndex];
    const owed = state.misses?.[next.id] ?? 0;
    if (owed <= 0) break;
    state.misses = { ...state.misses, [next.id]: owed - 1 };
    state.lastAction += ` 🚫 ${shownName(next)} ${next.name === 'You' ? 'miss' : 'misses'} a go.`;
    advanceTurn(state);
  }
};

const addMisses = (state: GameState, player: Player, count: number) => {
  if (count > 0) state.misses = { ...state.misses, [player.id]: (state.misses?.[player.id] ?? 0) + count };
};

// --- GAME ACTIONS ---

const BOT_AVATARS = ['🐯', '🐼', '🦊', '🐨', '🦁', '🐸', '🦄', '🐙'];
const HUMAN_AVATAR = '😎';

export const createNewGame = (
  numPlayers: number = 4,
  difficulty: Difficulty = Difficulty.Medium,
  gameMode: GameMode = GameMode.VsBot,
  playerNames?: string[],
  seed?: string,
  rules?: GameRuleFlags
): GameState => {
  if (numPlayers < 2) numPlayers = 2;
  if (numPlayers > 4) numPlayers = 4;

  const rng = seed ? createSeededRng(seed) : Math.random;
  let deck = createDeck();
  deck = shuffleDeck(deck, rng);

  const players: Player[] = [];
  const handSize = (numPlayers === 2 ? rules?.twoPlayerHand : undefined) ?? rules?.handSize ?? 7;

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
  for (let tries = 0; startCard && isPowerCard(startCard, rules) && tries < deck.length; tries++) {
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

  // The rest are only set by the ready-made variants in core/ruleVariants.ts.
  variant?: string;                // Which ready-made variant these rules are
  handSize?: number;               // Cards dealt to each player (7)
  twoPlayerHand?: number;          // Cards dealt when only two play (the same)
  drawCount?: number;              // Cards taken when you can't play (1)
  playDrawn?: boolean;             // A card you draw may be played straight away if it fits
  wildRank?: Rank;                 // The rank that names the next suit (Ace)
  wildMatches?: boolean;           // That card must match the suit or rank like any other
  wildBlocksTwo?: boolean;         // It can also be played on a 2, which cancels the pick-up
  wildPlaysOn?: boolean;           // After naming a suit, the same player may play a card of it
  wildFinishDraws?: boolean;       // You can't go out on it: play it, then draw a card
  skipRank?: Rank;                 // The rank that makes the next player miss a go (8)
  skipAnswer?: boolean;            // It can be passed on with another of the same rank (true)
  skipsAdd?: boolean;              // Each one passed on adds another missed go
  reverseRank?: Rank;              // The rank that reverses play (King)
  reverseTwoPlayers?: 'again' | 'none'; // With two players a reverse means go again, or nothing
  blackJackPickUp?: number;        // Cards a Black Jack makes you pick up (5)
  blackJackAnswer?: 'jack' | 'red'; // What answers a Black Jack: any Jack, or only a Red Jack
  redJackRest?: 'next' | 'self';   // Who picks up what a Red Jack leaves over
  fourPickUp?: boolean;            // 4s make the next player pick up 4
  kingOfHeartsPickUp?: number;     // The King of Hearts is a pick-up, answered by the 2 of Hearts
  aceOfHeartsPickUp?: number;      // The Ace of Hearts is a pick-up, cancelled by the Ace of Spades
  blackQueenSwap?: boolean;        // A Black Queen swaps hands with the player on your left
  suitRuns?: boolean;              // Play cards of the same suit in number order in one go
  multiRanks?: Rank[];             // Only these ranks can be doubled up
  sevenRunPowers?: 'last' | 'none'; // In a 7 run the last card's power counts, or none do
  noFinishRanks?: Rank[];          // Your last card can't be one of these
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
      return isRedJack(card) || (isBlackJack(card) && rules?.blackJackAnswer !== 'red');
    }
    if (rules?.kingOfHeartsPickUp && topDiscard.rank === Rank.King) {
      return card.rank === Rank.Two && card.suit === Suit.Hearts;
    }
    if (rules?.aceOfHeartsPickUp && topDiscard.rank === Rank.Ace) {
      return card.rank === Rank.Ace && card.suit === Suit.Spades;
    }
    if (rules?.wildBlocksTwo && isTwo(topDiscard) && card.rank === wildRank(rules)) {
      return true;
    }
    // Facing a 2: another 2, or (in the "2 or a Jack" version) any Jack.
    if (jackAnswersTwo(topDiscard, rules) && (isBlackJack(card) || isRedJack(card))) {
      return true;
    }
    return card.rank === topDiscard.rank;
  }
  // An Ace (or the variant's own suit changer) goes on anything, and covers a Queen.
  if (card.rank === wildRank(rules) && rules?.enableAceSuit !== false && !rules?.wildMatches) {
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

// A run goes up or down one at a time in the same suit. Where doubles are allowed they can be mixed in.
const fitsRun = (card: Card, top: Card, rules?: GameRuleFlags): boolean =>
  (card.suit === top.suit && Math.abs(runValue(card) - runValue(top)) === 1)
  || (rules?.multiPlay !== false && card.rank === top.rank);
// Aces are low in a run.
const runValue = (card: Card): number => (card.rank === Rank.Ace ? 1 : getRankValue(card.rank));

export const isPlayable = (card: Card, ctx: PlayContext, rules?: GameRuleFlags): boolean => {
  if (ctx.handSize === 1 && cantFinishOn(card, rules)) return false;
  if (ctx.wildStep === 'play') return true;
  if (ctx.chain) {
    if (ctx.chain.drawn) return card.id === ctx.chain.drawn;
    if (ctx.chain.named) return card.suit === ctx.chosenSuit;
    if (ctx.chain.run) return fitsRun(card, ctx.top, rules);
    return ctx.chain.suit ? card.suit === ctx.chain.suit : card.rank === ctx.chain.rank;
  }
  if (ctx.pendingSkip) return card.rank === skipRank(rules);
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
const endTurn = (state: GameState, rules?: GameRuleFlags, swapped: boolean = false) => {
  const mover = state.players[state.currentPlayerIndex];
  if (rules?.lastCardCall !== false && mover.hand.length === 1 && !swapped) {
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

const RANK_NAMES: Partial<Record<Rank, string>> = { [Rank.Ace]: 'Ace', [Rank.King]: 'King', [Rank.Queen]: 'Queen', [Rank.Jack]: 'Jack' };
/** "Ace", "Jack" or "8", for the words on the table. */
export const rankName = (rank: Rank): string => RANK_NAMES[rank] ?? rank;

// The immediate effect of one card: pick-ups, a Red Jack's cancel, a King's reverse.
// Returns the line shown on the table.
const applyPower = (state: GameState, card: Card, prevTop: Card | undefined, player: Player, rules?: GameRuleFlags): string => {
  const power = cardPower(card, rules);
  const attacked = state.pendingPickup > 0;
  const facingJacks = attacked && !!prevTop && (prevTop.rank === Rank.Jack || jackAnswersTwo(prevTop, rules));
  if (power?.kind === 'pickup') {
    state.pendingPickup += power.amount;
    const stacked = state.pendingPickup > power.amount;
    if (isTwo(card)) return stacked ? `💥 +2! Pick up ${state.pendingPickup}!` : '💥 +2 Cards Attack!';
    if (isBlackJack(card)) return stacked ? `🔥 Black Jack! Pick up ${state.pendingPickup}!` : `🔥 +${power.amount} Cards MEGA Attack!`;
    return `💥 ${rankName(card.rank)}${card.rank === Rank.Four ? '' : ' of Hearts'}! Pick up ${state.pendingPickup}!`;
  }
  if (isRedJack(card) && facingJacks) {
    const per = rules?.blackJackPickUp ?? 5;
    const all = rules?.redJack !== 'one' || (rules?.redJackRest === 'self' && isTwo(prevTop!));
    state.pendingPickup = all ? 0 : Math.max(0, state.pendingPickup - per);
    if (state.pendingPickup > 0) {
      return rules?.redJackRest === 'self'
        ? `🛡️ RED JACK! ${shownName(player)} cancelled one Black Jack.`
        : `🛡️ RED JACK! ${shownName(player)} cancelled 5 — still ${state.pendingPickup} to pick up!`;
    }
    return `🛡️ RED JACK! ${shownName(player)} canceled the ${isTwo(prevTop!) ? 'pick-up' : 'Black Jack'}!`;
  }
  if (power?.kind === 'cancel' && card.rank === Rank.Ace && attacked && prevTop?.rank === Rank.Ace) {
    state.pendingPickup = 0;
    return `🛡️ ACE OF SPADES! ${shownName(player)} cancelled the pick-up!`;
  }
  if (power?.kind === 'wild' && attacked && rules?.wildBlocksTwo) {
    state.pendingPickup = 0;
  }
  if (power?.kind === 'skip') state.skipCount = (state.skipCount ?? 0) + 1;
  if (power?.kind === 'reverse') {
    if (state.players.length > 2) {
      state.direction = (state.direction * -1) as 1 | -1;
      return '↩️ Reverse!';
    }
    if (rules?.reverseTwoPlayers !== 'none') return '↩️ Reverse! (2 players: go again)';
  }
  return `${shownName(player)} played ${card.rank}${card.suit}`;
};

// Whether the player may keep playing after `card`: more of the same rank, the rest of a 7's suit, or a run.
// `current` is the go so far (null for the first card) and `answering` means it answered an attack or a skip.
const nextChain = (
  current: PlayChain | null, card: Card, hand: Card[], direction: 1 | -1, answering: boolean, rules?: GameRuleFlags
): PlayChain | null => {
  if (hand.length === 0) return null;
  // Your last card can't be a power card: then there's nothing left you could add.
  if (hand.length === 1 && cantFinishOn(hand[0], rules)) return null;
  if (current?.suit) return hand.some(c => c.suit === current.suit) ? current : null;
  if ((!current || current.run) && rules?.sevenRun && card.rank === Rank.Seven && hand.some(c => c.suit === card.suit)) {
    return { suit: card.suit };
  }
  const power = cardPower(card, rules);
  if (power?.kind === 'cover') return null; // another Queen already covers her
  // A run can't follow a card that answered an attack or a skip: that card has to stay on top.
  if (rules?.suitRuns && !answering && !current?.rank && !(power?.kind === 'wild' && rules.wildPlaysOn)) {
    return hand.some(c => fitsRun(c, card, rules)) ? { run: true, direction: current?.run ? current.direction : direction } : null;
  }
  if (rules?.multiPlay === false || (rules?.multiRanks && !rules.multiRanks.includes(card.rank))) return null;
  return hand.some(c => c.rank === card.rank) ? { rank: card.rank } : null;
};

// A Black Queen trades the whole hand with the player on the left, whichever way play is going.
const swapWithLeft = (state: GameState) => {
  const player = state.players[state.currentPlayerIndex];
  const left = state.players[(state.currentPlayerIndex + 1) % state.players.length];
  const mine = player.hand;
  player.hand = player.isBot ? left.hand : sortHand(left.hand);
  left.hand = left.isBot ? mine : sortHand(mine);
  state.lastAction = `👸 Black Queen! ${shownName(player)} swapped hands with ${left.name === 'You' ? 'you' : left.name}!`;
};

// The player has finished playing cards: the top card decides what happens next.
const finishPlay = (state: GameState, rules?: GameRuleFlags) => {
  const player = state.players[state.currentPlayerIndex];
  const top = state.discardPile[state.discardPile.length - 1];
  const chain = state.chain;
  state.chain = null;
  // Keeping a drawn card, or adding nothing after naming a suit: no new card to act on.
  if (chain?.drawn || chain?.named) {
    if (chain.drawn) state.lastAction = `${player.name} drew a card and kept it`;
    endTurn(state, rules);
    return;
  }
  // In a 7 run only the last card's power counts (or, in some versions, none do).
  if (chain?.suit) {
    if (rules?.sevenRunPowers === 'none') {
      endTurn(state, rules);
      return;
    }
    state.lastAction = applyPower(state, top, state.discardPile[state.discardPile.length - 2], player, rules);
  }

  switch (cardPower(top, rules)?.kind) {
    case 'cover':
      // QUEEN = must be covered: the same player plays again, or picks up one card.
      state.coverRequired = true;
      state.lastAction = rules?.queenCover === 'any'
        ? '👑 Queen! Cover it with any card, or pick up one.'
        : `👑 Queen! Cover it with a ${top.suit} (or a Queen), or pick up one.`;
      return;
    case 'wild':
      // ACE = name the next suit. The go ends once the suit is chosen.
      state.pendingSuitChoice = true;
      state.lastAction = `${top.rank === Rank.Ace ? '🅰️' : '🎨'} ${rankName(top.rank)}! ${shownName(player)} ${player.name === 'You' ? 'choose' : 'chooses'} a suit…`;
      return;
    case 'reverse':
      // With two players a reverse hands the turn straight back.
      if (state.players.length === 2 && rules?.reverseTwoPlayers !== 'none') return;
      break;
    case 'skip':
      if (rules?.skipAnswer === false) {
        // The next player misses their go and can't pass it on.
        const n = state.players.length;
        addMisses(state, state.players[(state.currentPlayerIndex + state.direction + n) % n], 1);
      } else {
        // 8 = the next player plays an 8 (passing it on) or misses their go.
        state.pendingSkip = true;
        const rank = skipRank(rules);
        const goes = rules?.skipsAdd ? state.skipCount ?? 1 : 1;
        state.lastAction = `🚫 Miss ${goes > 1 ? `${goes} goes` : 'a go'}! Next player: play ${rank === Rank.Eight ? 'an' : 'a'} ${rankName(rank)} or miss ${goes > 1 ? 'them' : 'your turn'}.`;
      }
      break;
    case 'swap':
      swapWithLeft(state);
      endTurn(state, rules, true);
      return;
    case 'cancel':
      if (rules?.redJackRest === 'self' && state.pendingPickup > 0) {
        const picked = drawInto(state, player, state.pendingPickup);
        state.pendingPickup = 0;
        state.lastAction += ` ${player.name === 'You' ? 'You pick' : `${player.name} picks`} up the other ${picked}.`;
      }
      break;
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

  // `current` is the go so far: null when this is the first card (or the first after a draw or a named suit).
  const current = state.chain && !state.chain.drawn && !state.chain.named ? state.chain : null;
  const answering = !current && (state.pendingPickup > 0 || !!state.pendingSkip);
  if (!current && !state.pendingSkip) state.skipCount = 0;
  state.chain = current;

  // Playing any card covers a Queen, answers a skip, and clears a named suit or Wild Card.
  state.chosenSuit = null;
  state.coverRequired = false;
  state.pendingSkip = false;
  state.wildStep = null;
  state.peekingCard = null;
  state.peekingPlayerId = null;

  // Some versions don't let you go out on the suit changer: you draw a card and the game carries on.
  const drewBack = player.hand.length === 0 && !!rules?.wildFinishDraws && card.rank === wildRank(rules)
    && drawInto(state, player, 1) > 0;
  if (drewBack) state.lastCardCall = player.id; // no "Last card!" to forget here

  // WIN CONDITION
  if (player.hand.length === 0) {
    state.winnerId = player.id;
    state.chain = null;
    state.lastAction = player.name === 'You' ? 'You win! 🎉' : `${player.name} wins! 🎉`;
    dropUndo(state);
    return state;
  }

  // --- SPECIAL CARD EFFECTS ---
  const inSevenRun = !!current?.suit;
  // In a run, a card that gets covered by the next number loses its power.
  if (current?.run && card.rank !== prevTop.rank) {
    state.pendingPickup = 0;
    state.skipCount = 0;
    state.direction = current.direction ?? state.direction;
  }
  state.lastAction = inSevenRun
    ? `7 run: ${shownName(player)} played ${card.rank}${card.suit}`
    : applyPower(state, card, prevTop, player, rules);

  const chain = drewBack ? null : nextChain(current, card, player.hand, currentState.direction, answering, rules);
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
    const goes = rules?.skipsAdd ? Math.max(1, state.skipCount ?? 1) : 1;
    addMisses(state, player, goes - 1); // this go is the first one missed
    state.skipCount = 0;
    state.lastAction = `🚫 ${shownName(player)} ${player.name === 'You' ? 'miss' : 'misses'} ${goes > 1 ? `${goes} goes` : 'a go'}`;
    passTurn(state);
    dropUndo(state);
    return state;
  }

  // If there's a penalty (pendingPickup > 0), they draw that many. Otherwise, they draw 1 card (2 in Take Two).
  const wasCoveringQueen = state.coverRequired;
  const countToDraw = state.pendingPickup > 0 ? state.pendingPickup : wasCoveringQueen ? 1 : rules?.drawCount ?? 1;
  const mayPlayDrawn = !!rules?.playDrawn && state.pendingPickup === 0 && !wasCoveringQueen;
  const held = new Set(player.hand.map(c => c.id));
  const actuallyDrawn = drawInto(state, player, countToDraw);

  if (state.pendingPickup > 0) {
    state.lastAction = `${player.name} had to pick up ${actuallyDrawn}! 😅`;
  } else if (wasCoveringQueen) {
    state.lastAction = `${player.name} couldn't cover the Queen and picked up a card`;
  } else {
    state.lastAction = actuallyDrawn === 2 ? `${player.name} drew 2 cards` : `${player.name} drew a card`;
  }

  // Clear penalty and advance turn
  state.pendingPickup = 0;
  state.coverRequired = false;
  state.wildStep = null;
  const drawn = mayPlayDrawn ? player.hand.find(c => !held.has(c.id)) : undefined;
  if (drawn && canPlay(state, drawn, rules)) {
    state.chain = { drawn: drawn.id }; // play it now, or tap the deck to keep it
    dropUndo(state);
    return state;
  }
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
  const left = state.players[(state.currentPlayerIndex + 1) % state.players.length];
  // A Black Queen that would hand us a bigger hand is worth keeping back, unless it wins the game.
  const badSwap = (c: Card) => cardPower(c, rules)?.kind === 'swap' && bot.hand.length > 1
    && !state.chain?.suit && left.hand.length >= bot.hand.length - 1;
  const validMoves = bot.hand.filter(card => canPlay(state, card, rules)
    && (difficulty === Difficulty.Easy || !badSwap(card)));

  // If we can't play, we draw (or end the go / miss it)
  if (validMoves.length === 0) {
    return { action: 'draw' };
  }

  // --- EASY MODE: Random play with occasional "mistakes" ---
  if (difficulty === Difficulty.Easy) {
    // 30% chance to just draw even if they could play (simulates mistakes)
    // In the ready-made variants, only while its hand is small: they have bigger pick-ups and often one
    // card a go, so skipping turns with a big hand can make a game drag on without end.
    const mayMistake = !rules?.variant || bot.hand.length <= 5;
    if (pending === 0 && !state.chain && mayMistake && Math.random() < 0.3) {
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
  const isAttack = (c: Card) => {
    const kind = cardPower(c, rules)?.kind;
    return kind === 'pickup' || kind === 'swap';
  };
  // An Ace goes on anything, so it is kept for when nothing else fits.
  const isAce = (c: Card) => cardPower(c, rules)?.kind === 'wild' && !state.chain;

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
  // In the ready-made variants it attacks once the next player is getting low, not at every chance.
  const seats = state.players.length;
  const nextUp = state.players[(((state.currentPlayerIndex + state.direction) % seats) + seats) % seats];
  const attackFirst = !rules?.variant || nextUp.hand.length <= 5;
  validMoves.sort((a, b) => {
    if (isAce(a) !== isAce(b)) return isAce(a) ? 1 : -1;
    // Prioritize attack cards
    const isAttackA = isAttack(a);
    const isAttackB = isAttack(b);
    if (isAttackA && !isAttackB) return attackFirst ? -1 : 1;
    if (!isAttackA && isAttackB) return attackFirst ? 1 : -1;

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
  const wild = state.discardPile[state.discardPile.length - 1];
  state.lastAction = `${wild.rank === Rank.Ace ? '🅰️' : '🎨'} ${shownName(player)} changed the suit to ${suit}!`;

  // Some versions let the same player carry on with a card of the suit they named.
  if (rules?.wildPlaysOn && player.hand.some(c => c.suit === suit)
    && !(player.hand.length === 1 && cantFinishOn(player.hand[0], rules))) {
    state.chain = { named: true };
    return state;
  }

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
