// core/moveHints.ts - The words on the table: what the deck button does now, what the turn banner
// says, and why a tapped card can't be played. Shared by the solo table and online rooms.
import { Card, Rank, Suit } from './types';
import { isPowerCard, type GameRuleFlags, type PlayContext } from './game';

const rankName = (rank: Rank): string =>
  ({ [Rank.Ace]: 'Ace', [Rank.King]: 'King', [Rank.Queen]: 'Queen', [Rank.Jack]: 'Jack' } as Partial<Record<Rank, string>>)[rank] ?? rank;

/** What tapping the deck does now. */
export const deckLabel = (ctx: PlayContext): string => {
  if (ctx.chain) return 'DONE';
  if (ctx.pendingSkip) return 'MISS GO';
  if (ctx.pendingPickup > 0) return `+${ctx.pendingPickup}`;
  return 'DRAW';
};

export const deckAriaLabel = (ctx: PlayContext, deckCount: number): string => {
  if (ctx.chain) return 'Done: end your go';
  if (ctx.pendingSkip) return 'Miss your go';
  if (ctx.pendingPickup > 0) return `Pick up ${ctx.pendingPickup} penalty cards`;
  return `Draw a card (${deckCount} left)`;
};

/** The banner shown when it is your go. */
export const turnBanner = (ctx: PlayContext): string => {
  if (ctx.chain?.suit) return `ADD ${ctx.chain.suit} OR DONE`;
  if (ctx.chain?.rank) return `ADD ${rankName(ctx.chain.rank).toUpperCase()} OR DONE`;
  if (ctx.pendingSkip) return 'PLAY 8 OR MISS GO';
  if (ctx.pendingPickup > 0) return 'DEFEND OR DRAW!';
  if (ctx.coverRequired) return 'COVER YOUR QUEEN!';
  return 'YOUR TURN!';
};

/** Whether the turn needs a decision other than a normal play (the deck glows). */
export const deckUrgent = (ctx: PlayContext): boolean =>
  !ctx.chain && (ctx.pendingPickup > 0 || !!ctx.pendingSkip);

/** Why `card` can't be played now. */
export const refusalMessage = (card: Card, ctx: PlayContext, rules?: GameRuleFlags): string => {
  if (rules?.noPowerFinish && ctx.handSize === 1 && isPowerCard(card, rules)) {
    return "🚫 You can't finish on a power card — tap the deck to draw.";
  }
  if (ctx.chain?.suit) return `7 run: add another ${ctx.chain.suit}, or tap DONE.`;
  if (ctx.chain?.rank) return `➕ Add another ${rankName(ctx.chain.rank)}, or tap DONE.`;
  if (ctx.pendingSkip) return '🚫 Play an 8 to pass it on — or tap the deck to miss your go.';
  const top = ctx.top;
  if (ctx.pendingPickup > 0) {
    if (rules?.enableStacking === false) return '🛡️ Answering attacks is off in Custom Rules — Pick Up!';
    if (top.rank === Rank.Jack) return '🛡️ Stack a Black Jack (J♠/J♣), cancel with a Red Jack (J♥/J♦), or Pick Up!';
    if (rules?.twoDefence === 'jack' && top.rank === Rank.Two) return '🛡️ Defend with a 2 or a Jack (Red Jack cancels it), or Pick Up!';
    return `🛡️ Defend with a ${top.rank} or Pick Up!`;
  }
  const ace = rules?.enableAceSuit !== false ? ' (or an Ace)' : '';
  const activeSuit: Suit = ctx.chosenSuit ?? top.suit;
  if (ctx.coverRequired) return `👑 Cover your Queen with a ${activeSuit} card (or a Queen${ace ? ' or an Ace' : ''}) — or tap the deck to pick up one.`;
  if (ctx.chosenSuit) return `🅰️ The suit is ${activeSuit}: play a ${activeSuit}${ace}!`;
  return `🚫 Match ${activeSuit} or ${top.rank}${ace}!`;
};

/** Whether to offer the "Last card!" button: you could go down to one card this go. */
export const canCallLastCard = (handSize: number, alreadyCalled: boolean, rules?: GameRuleFlags): boolean =>
  rules?.lastCardCall !== false && handSize === 2 && !alreadyCalled;
