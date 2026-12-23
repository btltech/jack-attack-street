// components/PlayingCard.tsx - Large, WCAG-accessible street-arcade playing card with power-card styling
import React from 'react';
import { Card, Rank, Suit } from '../core/types';
import { cardPower } from '../core/game';
import type { GameRules } from '../core/ruleVariants';
import { themes } from '../core/themes';
import type { CardTheme } from '../core/themes';

const defaultBackTheme: CardTheme = themes.find(t => t.isDefault) ?? themes[0];

const SUIT_NAMES: Record<Suit, string> = {
  [Suit.Hearts]: 'Hearts',
  [Suit.Diamonds]: 'Diamonds',
  [Suit.Clubs]: 'Clubs',
  [Suit.Spades]: 'Spades',
};

const RANK_NAMES: Record<Rank, string> = {
  [Rank.Two]: '2', [Rank.Three]: '3', [Rank.Four]: '4', [Rank.Five]: '5',
  [Rank.Six]: '6', [Rank.Seven]: '7', [Rank.Eight]: '8', [Rank.Nine]: '9',
  [Rank.Ten]: '10', [Rank.Jack]: 'Jack', [Rank.Queen]: 'Queen', [Rank.King]: 'King',
  [Rank.Ace]: 'Ace',
};

// The back of a card: a themed lattice, a pale border and a soft drop shadow.
export const getThemeCardBackStyle = (theme?: CardTheme): React.CSSProperties => {
  const t = theme ?? defaultBackTheme;
  return {
    background: t.cardBackStyle,
    backgroundColor: t.cardBackColor,
    boxShadow:
      'inset 0 0 0 3px rgba(255,255,255,0.88), inset 0 0 0 5px rgba(0,0,0,0.35), 0 2px 3px rgba(0,0,0,0.45), 0 12px 20px -6px rgba(0,0,0,0.65)',
  };
};

// The label on a power card. A card whose power is switched off in these rules gets none.
const getPowerMeta = (card: Card, rules?: GameRules): { label: string; aria: string; badgeClass: string; cardAccent: string; isBlackJack?: boolean } | null => {
  const power = cardPower(card, rules);
  switch (power?.kind) {
    case 'pickup':
      if (card.rank === Rank.Jack) {
        return {
          label: `🔥 +${power.amount}`,
          aria: `Black Jack plus ${power.amount} attack`,
          badgeClass: 'bg-amber-400 text-slate-950 border border-yellow-200',
          cardAccent: 'bg-gradient-to-b from-slate-900 via-gray-950 to-black border-amber-400 text-white',
          isBlackJack: true,
        };
      }
      return { label: `💥 +${power.amount}`, aria: `plus ${power.amount} attack`, badgeClass: 'bg-red-700 text-white', cardAccent: 'border-red-400' };
    case 'cancel':
      return {
        label: '🛡️ CANCEL',
        aria: card.rank === Rank.Jack ? 'Red Jack cancels Black Jack attack' : 'cancels the Ace of Hearts',
        badgeClass: 'bg-rose-700 text-white',
        cardAccent: 'border-rose-400',
      };
    case 'cover':
      return { label: '👑 COVER', aria: 'Queen: must be covered', badgeClass: 'bg-purple-700 text-white', cardAccent: 'border-purple-500' };
    case 'swap':
      return { label: '👸 SWAP', aria: 'swaps hands with the player on your left', badgeClass: 'bg-fuchsia-700 text-white', cardAccent: 'border-fuchsia-500' };
    case 'reverse':
      return { label: '↩️ REVERSE', aria: 'Reverse direction', badgeClass: 'bg-indigo-700 text-white', cardAccent: 'border-indigo-400' };
    case 'run':
      return { label: '7️⃣ RUN', aria: 'plays the rest of its suit', badgeClass: 'bg-emerald-700 text-white', cardAccent: 'border-emerald-400' };
    case 'skip':
      return { label: '🚫 SKIP', aria: 'Skip turn', badgeClass: 'bg-sky-700 text-white', cardAccent: 'border-sky-400' };
    case 'wild':
      // The standard Ace has never carried a label. Another rank needs one, or nobody would guess.
      return card.rank === Rank.Ace ? null
        : { label: '🎨 SUIT', aria: 'changes the suit', badgeClass: 'bg-teal-700 text-white', cardAccent: 'border-teal-400' };
    default:
      return null;
  }
};

interface PlayingCardProps {
  card: Card;
  theme?: CardTheme;
  /** The rules in play. Left out, the card shows its standard power. */
  rules?: GameRules;
  size?: 'hand' | 'discard';
  playable?: boolean;
  canStack?: boolean;
  dimmed?: boolean;
  sorting?: boolean;
  hidden?: boolean;
  style?: React.CSSProperties;
  onClick?: (e: React.MouseEvent<HTMLElement>) => void;
}

const isCourt = (rank: Rank): boolean => rank === Rank.Jack || rank === Rank.Queen || rank === Rank.King;

const PlayingCard: React.FC<PlayingCardProps> = ({
  card,
  theme,
  rules,
  size = 'hand',
  playable = false,
  canStack = false,
  dimmed = false,
  sorting = false,
  hidden = false,
  style,
  onClick,
}) => {
  const isRed = card.suit === Suit.Hearts || card.suit === Suit.Diamonds;
  const power = getPowerMeta(card, rules);
  const isDarkThemeFace = Boolean(theme && (theme.id === 'dark' || theme.id === 'neon'));
  const isDarkCard = Boolean(power?.isBlackJack || isDarkThemeFace);

  // WCAG AAA high-contrast suit colors
  const suitColor = power?.isBlackJack
    ? 'text-yellow-300'
    : isDarkThemeFace
      ? (isRed ? 'text-rose-300' : 'text-cyan-200')
      : (isRed ? 'text-red-700' : 'text-slate-950');

  const faceBg = power?.isBlackJack
    ? power.cardAccent
    : theme?.cardFaceStyle
      ? `${theme.cardFaceStyle} ${power?.cardAccent || 'border-stone-300'}`
      : `bg-stone-50 ${power?.cardAccent || 'border-stone-300'}`;

  const cardDescription = `${RANK_NAMES[card.rank]} of ${SUIT_NAMES[card.suit]}${power ? `, ${power.aria}` : ''}${playable ? ', playable' : ''}`;
  const court = isCourt(card.rank);
  const faceClass = `pc ${isDarkCard ? 'pc-dark' : ''} ${faceBg}`;

  // The same face is used for the hand and for the discard pile; `big` scales the centre.
  const corner = (large?: boolean, flipped?: boolean) => (
    <div
      className={`flex flex-col items-center leading-[0.9] ${flipped ? 'transform rotate-180' : ''}`}
      aria-hidden="true"
    >
      <span className={`font-card font-black ${large ? 'text-3xl sm:text-4xl' : 'text-[1.7rem] sm:text-3xl lg:text-4xl'} ${suitColor}`}>{card.rank}</span>
      <span className={`${large ? 'text-3xl sm:text-4xl' : 'text-2xl sm:text-3xl lg:text-4xl'} leading-none ${suitColor}`}>{card.suit}</span>
    </div>
  );

  const centre = (large?: boolean) => (
    <div className={`absolute inset-0 flex items-center justify-center pointer-events-none ${suitColor}`} aria-hidden="true">
      {court ? (
        <>
          <div className="pc-frame absolute inset-x-[24%] inset-y-[19%]" />
          <span className={`relative font-card font-black ${large ? 'text-7xl sm:text-8xl' : 'text-5xl sm:text-6xl lg:text-7xl'}`} style={{ textShadow: '0 2px 0 rgba(255,255,255,0.4)' }}>
            {card.rank}
          </span>
        </>
      ) : (
        <span className={`pc-pip ${card.rank === Rank.Ace ? (large ? 'text-[9rem]' : 'text-7xl sm:text-8xl lg:text-9xl') : (large ? 'text-8xl sm:text-9xl' : 'text-5xl sm:text-6xl lg:text-7xl')} leading-none`}>
          {card.suit}
        </span>
      )}
    </div>
  );

  if (size === 'discard') {
    return (
      <div
        role="img"
        aria-label={`Top discard card: ${cardDescription}`}
        className={`w-28 h-40 sm:w-36 sm:h-52 lg:w-40 lg:h-56 ${faceClass} rounded-[14px] border flex flex-col items-center justify-center relative overflow-hidden select-none`}
        style={style}
      >
        {centre(true)}
        {power && (
          <span className={`absolute bottom-[26%] z-10 px-2.5 py-0.5 rounded-md text-[11px] sm:text-xs font-black tracking-wider shadow ${power.badgeClass}`}>
            {power.label}
          </span>
        )}
        <div className="absolute top-2 left-2.5">{corner(true)}</div>
        <div className="absolute bottom-2 right-2.5">{corner(true, true)}</div>
      </div>
    );
  }

  return (
    <button
      type="button"
      data-card-id={card.id}
      onClick={onClick}
      aria-label={cardDescription}
      aria-disabled={!playable}
      style={{ ...style, opacity: hidden ? 0 : undefined }}
      className={`relative w-24 h-36 sm:w-28 sm:h-40 lg:w-32 lg:h-48 rounded-[14px] border flex flex-col justify-between p-2 transition-all duration-200 select-none overflow-hidden text-left focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white focus-visible:z-50 ${faceClass} ${
        playable
          ? 'pc-playable cursor-pointer hover:scale-110 hover:-translate-y-4 z-40 playable-card-glow'
          : 'cursor-default'
      } ${dimmed ? 'grayscale brightness-[0.6]' : ''} ${canStack ? 'pc-stack animate-pulse' : ''} ${sorting ? 'sorting-card' : ''}`}
    >
      <div className="self-start z-10">{corner()}</div>
      {centre()}

      {/* Power Card Micro-Badge */}
      {power && (
        <div className="absolute inset-x-1 bottom-[22%] flex justify-center pointer-events-none z-10" aria-hidden="true">
          <span className={`px-1.5 py-0.5 rounded-md text-[9px] sm:text-[10px] lg:text-xs font-black tracking-wider shadow whitespace-nowrap ${power.badgeClass}`}>
            {power.label}
          </span>
        </div>
      )}

      <div className="self-end z-10">{corner(false, true)}</div>
    </button>
  );
};

export default PlayingCard;
