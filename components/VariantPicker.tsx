// components/VariantPicker.tsx - Pick a version of the game, or your own rules, before an offline game
import React, { useState } from 'react';
import { GameRules, RULE_VARIANTS, matchVariant } from '../core/ruleVariants';

interface VariantPickerProps {
    rules: GameRules;
    myRules: GameRules | null;
    onPick: (rules: GameRules) => void;
}

const VariantPicker: React.FC<VariantPickerProps> = ({ rules, myRules, onPick }) => {
    const current = matchVariant(rules);
    const [open, setOpen] = useState(false); // phones only: the list is folded away so PLAY NOW stays close
    const options = [
        ...RULE_VARIANTS.map(v => ({ key: v.id as string, name: v.name, emoji: v.emoji, rules: v.rules, on: current?.id === v.id })),
        ...(myRules ? [{ key: 'mine', name: 'My rules', emoji: '⚙️', rules: myRules, on: !current }] : []),
    ];

    return (
        <div className="text-left">
            <p id="variant-label" className="text-purple-200 text-xs mb-2 font-bold uppercase tracking-wide">Version</p>
            <button
                type="button"
                aria-expanded={open}
                aria-controls="variant-list"
                onClick={() => setOpen(!open)}
                className="sm:hidden w-full min-h-12 px-4 py-2 rounded-xl font-bold text-sm bg-yellow-400 border-b-4 border-yellow-600 text-black shadow-lg flex items-center justify-between gap-2"
            >
                <span><span aria-hidden="true">{current?.emoji ?? '⚙️'}</span> {current?.name ?? 'My rules'}</span>
                <span className="text-xs">{open ? 'Close ▴' : `${options.length} versions ▾`}</span>
            </button>
            <div id="variant-list" className={`${open ? 'grid mt-2' : 'hidden'} sm:grid sm:mt-0 grid-cols-2 sm:grid-cols-4 gap-2`} role="group" aria-labelledby="variant-label">
                {options.map(o => (
                    <button
                        key={o.key}
                        type="button"
                        aria-pressed={o.on}
                        onClick={() => { onPick(o.rules); setOpen(false); }}
                        className={`min-h-11 px-2 py-2 rounded-xl font-bold text-xs sm:text-sm leading-tight border-b-4 transition-all ${o.key === 'mine' ? 'col-span-2 sm:col-span-4' : ''} ${o.on
                            ? 'bg-yellow-400 border-yellow-600 text-black shadow-lg'
                            : 'bg-indigo-800/80 border-indigo-950 text-indigo-200 hover:bg-indigo-700'}`}
                    >
                        <span aria-hidden="true">{o.emoji}</span> {o.name}
                    </button>
                ))}
            </div>
            <p aria-live="polite" className="text-xs text-purple-100 mt-2 min-h-[2rem]">
                {current ? current.description : 'Your own mix from Custom Rules.'}
            </p>
            {current && (
                <details key={current.id} className="text-xs text-purple-100">
                    <summary className="cursor-pointer font-bold text-yellow-300 py-2">How to play {current.name}</summary>
                    <ul className="list-disc pl-5 space-y-1 pb-1">
                        {current.howTo.map(line => <li key={line}>{line}</li>)}
                    </ul>
                </details>
            )}
        </div>
    );
};

export default VariantPicker;
