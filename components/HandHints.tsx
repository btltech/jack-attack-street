// components/HandHints.tsx - Hints overlay to help players make better choices

import React from 'react';
import { Card, GameState } from '../core/types';
import { canPlay, cardPower, rankName, skipRank, type GameRuleFlags } from '../core/game';

interface HandHintsProps {
    gameState: GameState;
    enabled: boolean;
    rules?: GameRuleFlags;
    powerUpsShown?: boolean; // on phones the hint then moves up, clear of the power-up row
}

interface CardSuggestion {
    card: Card;
    reason: string;
    priority: number; // Higher = better play
}

const getCardSuggestions = (gameState: GameState, rules?: GameRuleFlags): CardSuggestion[] => {
    const player = gameState.players[0]; // Human player is always index 0
    const suggestions: CardSuggestion[] = [];

    const mustDefend = gameState.pendingPickup > 0;

    player.hand.forEach(card => {
        if (!canPlay(gameState, card, rules)) return;

        let priority = 0;
        let reason = '';

        const power = cardPower(card, rules);
        const chain = gameState.chain;
        if (chain) {
            priority = 80;
            reason = chain.drawn ? '✓ The card you drew fits'
                : chain.named ? `✓ Carry on with a ${gameState.chosenSuit}`
                    : chain.run ? '➕ Add it to your run'
                        : chain.suit ? `➕ 7 run: add more ${chain.suit}` : '➕ Add it in the same go';
        } else if (gameState.pendingSkip) {
            priority = 90;
            reason = '🚫 Pass the miss-a-go on!';
        // Defense against attack
        } else if (mustDefend) {
            if (power?.kind === 'cancel') {
                priority = 98;
                reason = card.rank === 'J' ? '🛡️ Red Jack - cancel the attack!' : '🛡️ Cancel the attack!';
            } else if (power?.kind === 'wild') {
                priority = 85;
                reason = '🛡️ Ace - block the 2!';
            } else if (card.rank === 'J') {
                priority = 95;
                reason = '🔥 Counter with Black Jack!';
            } else {
                priority = 90;
                reason = `🛡️ Defend with ${card.rank} - pass attack!`;
            }
        } else {
            // Strategic priorities
            switch (power?.kind) {
                // Play attack cards to pressure opponent
                case 'pickup':
                    priority = card.rank === '2' ? 70 : card.rank === 'J' ? 85 : 80;
                    reason = card.rank === 'J' ? '🔥 Devastating Black Jack attack!' : `💥 Attack! Next player draws ${power.amount}`;
                    break;
                // A Queen has to be covered, so it is only a good play with a cover in hand
                case 'cover': {
                    const covers = player.hand.filter(c => c.id !== card.id && (rules?.queenCover === 'any' || c.suit === card.suit || c.rank === 'Q')).length;
                    priority = covers >= 1 ? 55 : 10;
                    reason = covers >= 1 ? '👑 Queen - you have a card to cover it' : '👑 Dump it, then pick up one: your hand won\'t grow';
                    break;
                }
                // Swapping hands only helps when the player on your left holds fewer cards
                case 'swap': {
                    const gain = player.hand.length - 1 - gameState.players[1].hand.length;
                    priority = gain > 0 || player.hand.length === 1 ? 88 : 3;
                    reason = gain > 0 ? '👸 Swap for a smaller hand!' : '👸 Swap hands (theirs is no smaller)';
                    break;
                }
                // The suit changer goes on anything, so keep it for when nothing else fits
                case 'wild':
                    priority = 5;
                    reason = card.rank === 'A' ? '🅰️ Ace: change the suit (best saved for later)' : `🎨 ${rankName(card.rank)}: change the suit (best saved for later)`;
                    break;
                case 'reverse':
                    priority = 45;
                    reason = '↩️ Reverse direction';
                    break;
                case 'skip':
                    priority = 50;
                    reason = '🚫 Next player misses a go';
                    break;
                case 'run':
                    priority = 60;
                    reason = `7️⃣ Then play the rest of your ${card.suit}`;
                    break;
                default:
                    priority = 30;
                    reason = '✓ Valid play';
            }
        }

        if (priority > 0) {
            suggestions.push({ card, reason, priority });
        }
    });

    // Sort by priority (highest first)
    return suggestions.sort((a, b) => b.priority - a.priority);
};

const HandHints: React.FC<HandHintsProps> = ({ gameState, enabled, rules, powerUpsShown }) => {
    if (!enabled) return null;

    const isPlayerTurn = gameState.currentPlayerIndex === 0;
    if (!isPlayerTurn) return null;

    const suggestions = getCardSuggestions(gameState, rules);
    const bestSuggestion = suggestions[0];

    const phonePosition = powerUpsShown
        ? "max-sm:top-[11.75rem] sm:max-md:top-auto sm:max-md:bottom-[16.75rem]"
        : "max-md:top-auto max-md:bottom-[16.75rem]";
    const positionClasses = `fixed top-[4.25rem] right-4 ${phonePosition} max-md:left-1/2 max-md:right-auto max-md:-translate-x-1/2 max-md:w-max z-40 max-w-[260px] text-center shadow-lg pointer-events-none`;

    if (!bestSuggestion) {
        if (gameState.chain) {
            return (
                <div className={`${positionClasses} plaque text-amber-100 px-4 py-2 rounded-lg font-bold text-xs md:text-sm`}>
                    💡 Nothing more to add - tap {gameState.chain.drawn ? 'KEEP' : 'DONE'}
                </div>
            );
        }
        if (gameState.pendingSkip) {
            return (
                <div className={`${positionClasses} plaque text-red-100 px-4 py-2 rounded-lg font-bold text-xs md:text-sm`}>
                    💡 No {rankName(skipRank(rules))} - tap the deck to miss your go
                </div>
            );
        }
        if (gameState.pendingPickup > 0) {
            return (
                <div className={`${positionClasses} plaque text-red-100 px-4 py-2 rounded-lg font-bold text-xs md:text-sm animate-pulse`}>
                    💡 No defense! Draw {gameState.pendingPickup} cards
                </div>
            );
        }
        return (
            <div className={`${positionClasses} plaque text-amber-100 px-4 py-2 rounded-lg font-bold text-xs md:text-sm`}>
                💡 {gameState.coverRequired ? 'Nothing covers your Queen - pick up one' : `No playable cards - draw ${rules?.drawCount === 2 ? 'two' : 'one'}!`}
            </div>
        );
    }

    return (
        <div className={`${positionClasses} plaque text-amber-100 px-4 py-2 rounded-lg font-bold text-xs md:text-sm`}>
            💡 Tip: Play {bestSuggestion.card.rank}{bestSuggestion.card.suit} - {bestSuggestion.reason}
        </div>
    );
};

export default HandHints;
