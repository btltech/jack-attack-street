// core/types.ts

// 1. Define Difficulty Levels
export enum Difficulty {
  Easy = 'easy',
  Medium = 'medium',
  Hard = 'hard',
}

// 2. Define the Suits
export enum Suit {
  Hearts = '♥',
  Diamonds = '♦',
  Clubs = '♣',
  Spades = '♠',
}

// 2. Define the Ranks
export enum Rank {
  Two = '2',
  Three = '3',
  Four = '4',
  Five = '5',
  Six = '6',
  Seven = '7',
  Eight = '8',
  Nine = '9',
  Ten = '10',
  Jack = 'J',
  Queen = 'Q',
  King = 'K',
  Ace = 'A',
}

// 3. Define the Card model
export interface Card {
  id: string;
  suit: Suit;
  rank: Rank;
}

// 4. Define the Player
export interface Player {
  id: string;
  name: string;
  avatar: string; // New: Emoji avatar
  isBot: boolean;
  hand: Card[];
}

// 5. Define Game Modes
export enum GameMode {
  VsBot = 'vs_bot',
  LocalMultiplayer = 'local_multiplayer',
  Tournament = 'tournament',
}

// 6. Define Tournament Config
export interface TournamentConfig {
  totalRounds: number;  // Best of 3, 5, or 7
  currentRound: number;
  scores: Record<string, number>;  // playerId -> wins
}

// A turn in which the player may keep playing: more cards of `rank`, or (after a 7) more of `suit`.
// The other three only happen in the ready-made variants.
export interface PlayChain {
  rank?: Rank;
  suit?: Suit;
  run?: boolean;        // The next number up or down in the same suit
  direction?: 1 | -1;   // Which way play was going before the run began
  drawn?: string;       // Only the card just drawn (its id)
  named?: boolean;      // A card of the suit just named
}

// 7. Define the full Game State
export interface GameState {
  deck: Card[];
  discardPile: Card[];
  players: Player[];
  currentPlayerIndex: number;
  direction: 1 | -1; // 1 = Clockwise, -1 = Counter-Clockwise
  winnerId: string | null;
  pendingPickup: number;
  lastAction: string;
  difficulty: Difficulty;
  gameMode: GameMode;

  // Power-up card states
  pendingSuitChoice: boolean;      // Ace played - waiting for the player to name a suit
  chosenSuit: Suit | null;         // The suit named with an Ace
  pendingSkip?: boolean;           // 8 played - the current player plays an 8 or misses this go
  skipCount?: number;              // How many skip cards are waiting (only counted up where they add)
  misses?: Record<string, number>; // Goes each player still has to miss
  chain?: PlayChain | null;        // The current player may keep playing (more of a rank, or a 7's suit)
  lastCardCall?: string | null;    // Player who called "Last card!" this turn
  peekingCard: Card | null;        // 7 played - showing one opponent card
  peekingPlayerId: string | null;  // The player whose card is being peeked
  pendingSwap: boolean;            // Dormant: only the legacy hand-swap power can set this
  coverRequired: boolean;          // Queen played - the same player must cover it (or pick up one card)

  // Tournament mode
  tournamentConfig: TournamentConfig | null;

  // Local multiplayer - pass screen
  showPassScreen: boolean;
  nextPlayerName: string;

  // Shop power-ups (games against bots only)
  extraTurnFor?: string | null;           // Double Time: this player keeps the turn once more
  wildStep?: 'discard' | 'play' | null;   // Wild Card: throw one away, then play any card

  // Undo support
  previousState: GameState | null;
  canUndo: boolean;
}