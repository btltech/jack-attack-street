// components/SuitPicker.tsx - Modal for naming the next suit after an Ace
import React, { useEffect, useRef } from 'react';
import { Rank, Suit } from '../core/types';
import { rankName } from '../core/game';

interface SuitPickerProps {
    onSelectSuit: (suit: Suit) => void;
    rank?: Rank; // the card that changed the suit (an Ace unless a variant says otherwise)
}

const SuitPicker: React.FC<SuitPickerProps> = ({ onSelectSuit, rank = Rank.Ace }) => {
    const firstSuit = useRef<HTMLButtonElement>(null);
    // Move focus into the dialog, so screen readers announce it and the keyboard starts on a suit.
    useEffect(() => { firstSuit.current?.focus(); }, []);

    const suits = [
        { suit: Suit.Hearts, name: 'Hearts', color: 'bg-red-500', hoverColor: 'hover:bg-red-400' },
        { suit: Suit.Diamonds, name: 'Diamonds', color: 'bg-red-500', hoverColor: 'hover:bg-red-400' },
        { suit: Suit.Clubs, name: 'Clubs', color: 'bg-gray-800', hoverColor: 'hover:bg-gray-700' },
        { suit: Suit.Spades, name: 'Spades', color: 'bg-gray-800', hoverColor: 'hover:bg-gray-700' },
    ];

    return (
        <div role="dialog" aria-modal="true" aria-labelledby="suit-picker-title" aria-describedby="suit-picker-prompt" className="fixed inset-0 bg-black/80 flex items-center justify-center z-[100] animate-in fade-in">
            <div className="bg-white rounded-3xl p-8 shadow-2xl border-4 border-yellow-400 max-w-sm w-full mx-4">
                <h2 id="suit-picker-title" className="text-3xl font-black text-center text-purple-600 mb-2"><span aria-hidden="true">{rank === Rank.Ace ? '🅰️' : '🎨'}</span> {rankName(rank).toUpperCase()}!</h2>
                <p id="suit-picker-prompt" className="text-center text-gray-600 font-bold mb-6">Name the next suit:</p>

                <div className="grid grid-cols-2 gap-4">
                    {suits.map(({ suit, name, color, hoverColor }, i) => (
                        <button
                            key={suit}
                            ref={i === 0 ? firstSuit : undefined}
                            type="button"
                            aria-label={name}
                            onClick={() => onSelectSuit(suit)}
                            className={`${color} ${hoverColor} text-white text-6xl py-6 rounded-2xl border-b-4 border-black/30 transition-all transform hover:scale-105 active:scale-95 shadow-lg focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-yellow-400`}
                        >
                            {suit}
                        </button>
                    ))}
                </div>
            </div>
        </div>
    );
};

export default SuitPicker;
