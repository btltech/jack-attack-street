// components/HandHints.tsx - Hints overlay to help players make better choices

import React from 'react';
import { Card, GameState } from '../core/types';
import { isValidMove, type GameRuleFlags } from '../core/game';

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
    const topCard = gameState.discardPile[gameState.discardPile.length - 1];
    const activeSuit = gameState.chosenSuit ?? topCard.suit;
    const suggestions: CardSuggestion[] = [];

    const mustDefend = gameState.pendingPickup > 0;

    player.hand.forEach(card => {
        const isValid = isValidMove(card, topCard, gameState.pendingPickup, gameState.chosenSuit, rules, gameState.coverRequired);
        if (!isValid) return;

        let priority = 0;
        let reason = '';

        // Defense against attack
        if (mustDefend) {
            if (card.rank === '2') {
                priority = 90;
                reason = '🛡️ Defend with 2 - pass attack!';
            } else if (card.rank === 'J' && (card.suit === '♠' || card.suit === '♣')) {
                priority = 95;
                reason = '🔥 Counter with Black Jack!';
            } else if (card.rank === 'J') {
                priority = 98;
                reason = '🛡️ Red Jack - cancel the attack!';
            }
        } else {
            // Strategic priorities

            // Play attack cards to pressure opponent
            if (card.rank === '2') {
                priority = 70;
                reason = '💥 Attack! Next player draws 2';
            } else if (card.rank === 'J' && (card.suit === '♠' || card.suit === '♣')) {
                priority = 85;
                reason = '🔥 Devastating Black Jack attack!';
            }

            // A Queen has to be covered, so it is only a good play with a cover in hand
            else if (card.rank === 'Q' && rules?.enableQueenCover !== false) {
                const covers = player.hand.filter(c => c.id !== card.id && (rules?.queenCover === 'any' || c.suit === card.suit || c.rank === 'Q')).length;
                if (covers >= 1) {
                    priority = 55;
                    reason = '👑 Queen - you have a card to cover it';
                } else {
                    priority = 10;
                    reason = '👑 Dump it, then pick up one: your hand won\'t grow';
                }
            }

            // King reverses the direction of play
            else if (card.rank === 'K') {
                priority = 45;
                reason = '↩️ Reverse direction';
            }

            // 8 makes the next player miss a go
            else if (card.rank === '8') {
                priority = 50;
                reason = '🚫 Next player misses a go';
            }

            // Regular playable card
            else {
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
        if (gameState.pendingPickup > 0) {
            return (
                <div className={`${positionClasses} plaque text-red-100 px-4 py-2 rounded-lg font-bold text-xs md:text-sm animate-pulse`}>
                    💡 No defense! Draw {gameState.pendingPickup} cards
                </div>
            );
        }
        return (
            <div className={`${positionClasses} plaque text-amber-100 px-4 py-2 rounded-lg font-bold text-xs md:text-sm`}>
                💡 {gameState.coverRequired ? 'Nothing covers your Queen - pick up one' : 'No playable cards - draw one!'}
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
