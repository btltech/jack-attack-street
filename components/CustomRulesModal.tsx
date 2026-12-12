// components/CustomRulesModal.tsx - Toggle specific card powers

import React, { useState, useEffect } from 'react';

export interface GameRules {
    enableAttack2: boolean;      // 2s make the next player pick up 2
    enableBlackJack: boolean;    // Black Jacks = pick up 5
    enableSkip: boolean;         // 8s: the next player misses a go
    enableReverse: boolean;      // Kings reverse the direction of play
    enableQueenCover: boolean;   // Queens must be covered
    enableStacking: boolean;     // Attack cards can be answered
    enableAceSuit: boolean;      // Aces go on anything and name the next suit
    multiPlay: boolean;          // Play more cards of the same rank in one go
    lastCardCall: boolean;       // Forget to call "Last card!" and pick up 2
    noPowerFinish: boolean;      // Your last card can't be a power card
    sevenRun: boolean;           // A 7 lets you play the rest of its suit
    queenCover: 'suit' | 'any';  // Cover a Queen with the same suit, or with any card
    twoDefence: 'two' | 'jack';  // A 2 is answered by a 2, or by a 2 or a Black / Red Jack
    redJack: 'all' | 'one';      // A Red Jack cancels the whole pick-up, or one Black Jack
}

const defaultRules: GameRules = {
    enableAttack2: true,
    enableBlackJack: true,
    enableSkip: true,
    enableReverse: true,
    enableQueenCover: true,
    enableStacking: true,
    enableAceSuit: true,
    multiPlay: true,
    lastCardCall: true,
    noPowerFinish: false,
    sevenRun: false,
    queenCover: 'suit',
    twoDefence: 'two',
    redJack: 'all',
};

// v2: the card powers changed (Kings reverse, Queens are covered), so older saved choices are not reused.
const RULES_STORAGE_KEY = 'jack-attack-custom-rules-v2';

export const loadRules = (): GameRules => {
    try {
        const saved = localStorage.getItem(RULES_STORAGE_KEY);
        if (saved) {
            const parsed = JSON.parse(saved);
            return {
                ...defaultRules,
                ...parsed,
                queenCover: parsed.queenCover === 'any' ? 'any' : 'suit',
                twoDefence: parsed.twoDefence === 'jack' ? 'jack' : 'two',
                redJack: parsed.redJack === 'one' ? 'one' : 'all',
            };
        }
    } catch (e) {
        console.error('Failed to load rules:', e);
    }
    return defaultRules;
};

export const saveRules = (rules: GameRules): void => {
    try {
        localStorage.setItem(RULES_STORAGE_KEY, JSON.stringify(rules));
    } catch (e) {
        console.error('Failed to save rules:', e);
    }
};

interface RuleToggleProps {
    label: string;
    emoji: string;
    description: string;
    enabled: boolean;
    onChange: (enabled: boolean) => void;
}

const RuleToggle: React.FC<RuleToggleProps> = ({ label, emoji, description, enabled, onChange }) => (
    <div className="flex items-center justify-between py-2">
        <div className="flex items-center gap-2">
            <span className="text-xl">{emoji}</span>
            <div>
                <div className="font-bold text-sm">{label}</div>
                <div className="text-xs text-purple-300">{description}</div>
            </div>
        </div>
        <button
            onClick={() => onChange(!enabled)}
            className={`w-12 h-7 rounded-full transition-all p-1 ${enabled ? 'bg-green-500' : 'bg-gray-600'
                }`}
        >
            <div
                className={`w-5 h-5 rounded-full bg-white shadow-md transition-all ${enabled ? 'translate-x-5' : 'translate-x-0'
                    }`}
            />
        </button>
    </div>
);

type ToggleKey = 'enableAttack2' | 'enableBlackJack' | 'enableSkip' | 'enableReverse' | 'enableQueenCover' | 'enableStacking'
    | 'enableAceSuit' | 'multiPlay' | 'lastCardCall' | 'noPowerFinish' | 'sevenRun';

interface RuleChoiceProps<T extends string> {
    label: string;
    emoji: string;
    value: T;
    options: Array<{ value: T; label: string; description: string }>;
    onChange: (value: T) => void;
}

// Pick one version of a rule (for example "same suit" or "any card").
function RuleChoice<T extends string>({ label, emoji, value, options, onChange }: RuleChoiceProps<T>) {
    const current = options.find(o => o.value === value);
    return (
        <div className="py-3 border-t border-white/10 mt-2">
            <div className="flex items-center gap-2 mb-2">
                <span className="text-xl">{emoji}</span>
                <div className="font-bold text-sm">{label}</div>
            </div>
            <div className="flex gap-2" role="radiogroup" aria-label={label}>
                {options.map(o => (
                    <button
                        key={o.value}
                        role="radio"
                        aria-checked={o.value === value}
                        onClick={() => onChange(o.value)}
                        className={`flex-1 rounded-xl px-2 py-2 text-xs font-bold border-2 transition-all ${o.value === value ? 'bg-green-500 border-green-300 text-white' : 'bg-white/10 border-white/20 text-purple-200'}`}
                    >
                        {o.label}
                    </button>
                ))}
            </div>
            {current && <div className="text-xs text-purple-300 mt-2">{current.description}</div>}
        </div>
    );
}

interface CustomRulesModalProps {
    onClose: () => void;
    rules: GameRules;
    onRulesChange: (rules: GameRules) => void;
}

const CustomRulesModal: React.FC<CustomRulesModalProps> = ({ onClose, rules, onRulesChange }) => {
    const [localRules, setLocalRules] = useState<GameRules>(rules);

    // Handle Escape key to close modal
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                onClose();
            }
        };
        document.addEventListener('keydown', handleKeyDown);
        return () => document.removeEventListener('keydown', handleKeyDown);
    }, [onClose]);

    const handleChange = (key: keyof GameRules, value: boolean | string) => {
        const newRules = { ...localRules, [key]: value };
        setLocalRules(newRules);
    };

    const handleSave = () => {
        onRulesChange(localRules);
        saveRules(localRules);
        onClose();
    };

    const handleReset = () => {
        setLocalRules(defaultRules);
    };

    const ruleItems: Array<{ key: ToggleKey; label: string; emoji: string; description: string }> = [
        { key: 'enableAttack2', label: '+2 Attack', emoji: '💥', description: 'Play a 2 to make the next player pick up 2' },
        { key: 'enableBlackJack', label: 'Black Jack Attack', emoji: '🔥', description: 'Black Jacks force a pick up of 5' },
        { key: 'enableSkip', label: 'Miss a Go (8s)', emoji: '🚫', description: 'The next player misses a go, unless they play an 8 to pass it on' },
        { key: 'enableReverse', label: 'Reverse (Kings)', emoji: '↩️', description: 'Kings reverse the direction of play' },
        { key: 'enableQueenCover', label: 'Cover the Queen', emoji: '👑', description: 'After a Queen you must cover it, or pick up one card' },
        { key: 'enableStacking', label: 'Answer Attacks', emoji: '📚', description: 'Answer a 2 or Black Jack instead of picking up' },
        { key: 'enableAceSuit', label: 'Ace Changes Suit', emoji: '🅰️', description: 'Play an Ace on anything and name the next suit' },
        { key: 'multiPlay', label: 'Play Doubles', emoji: '➕', description: 'Play more cards of the same rank in one go' },
        { key: 'lastCardCall', label: 'Call "Last Card"', emoji: '📣', description: 'Forget to call it before your last card? Pick up 2' },
    ];

    // House rules that only some groups play, off unless chosen.
    const houseRuleItems: Array<{ key: ToggleKey; label: string; emoji: string; description: string }> = [
        { key: 'noPowerFinish', label: 'No Finishing on Power Cards', emoji: '⛔', description: 'Your last card can’t be a 2, 8, Jack, Queen, King or Ace' },
        { key: 'sevenRun', label: '7 Run', emoji: '7️⃣', description: 'A 7 lets you play the rest of its suit too; only the last card’s power counts' },
    ];

    return (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-[100] p-4">
            <div className="bg-gradient-to-br from-indigo-900 to-purple-900 text-white rounded-[2rem] max-w-md w-full relative shadow-2xl border-4 border-yellow-400 max-h-[90vh] overflow-hidden flex flex-col">
                {/* Sticky Header */}
                <div className="sticky top-0 z-10 bg-gradient-to-br from-indigo-900 to-purple-900 p-6 pb-4 border-b border-white/10">
                    <button
                        onClick={onClose}
                        className="absolute top-4 right-4 text-3xl hover:rotate-90 transition-transform"
                        aria-label="Close modal"
                    >
                        ❌
                    </button>

                    <h3 className="text-2xl font-black text-center text-yellow-400">⚙️ Custom Rules</h3>
                    <p className="text-sm text-purple-300 text-center mt-2">Choose which version of the rules you play</p>
                </div>

                {/* Scrollable Content */}
                <div className="overflow-y-auto flex-1 p-6 pt-4">
                    <div className="bg-white/10 rounded-xl p-4 mb-4">
                        {ruleItems.map((item) => (
                            <RuleToggle
                                key={item.key}
                                label={item.label}
                                emoji={item.emoji}
                                description={item.description}
                                enabled={localRules[item.key]}
                                onChange={(val) => handleChange(item.key, val)}
                            />
                        ))}
                        <RuleChoice
                            label="How a Queen is covered"
                            emoji="👑"
                            value={localRules.queenCover}
                            options={[
                                { value: 'suit', label: 'Same suit', description: 'Cover it with a card of the Queen’s suit (or another Queen).' },
                                { value: 'any', label: 'Any card', description: 'Cover it with any card you like.' },
                            ]}
                            onChange={(v) => handleChange('queenCover', v)}
                        />
                        <RuleChoice
                            label="What answers a 2"
                            emoji="💥"
                            value={localRules.twoDefence}
                            options={[
                                { value: 'two', label: 'A 2', description: 'Only another 2 passes the pick-up on.' },
                                { value: 'jack', label: '2 or a Jack', description: 'A 2, a Black Jack (adds 5) or a Red Jack (cancels it) can answer.' },
                            ]}
                            onChange={(v) => handleChange('twoDefence', v)}
                        />
                        <RuleChoice
                            label="What a Red Jack cancels"
                            emoji="🛡️"
                            value={localRules.redJack}
                            options={[
                                { value: 'all', label: 'The lot', description: 'A Red Jack wipes out the whole pick-up, however big.' },
                                { value: 'one', label: 'One Black Jack', description: 'A Red Jack takes off 5; the rest still has to be answered or picked up.' },
                            ]}
                            onChange={(v) => handleChange('redJack', v)}
                        />
                    </div>
                    <div className="bg-white/10 rounded-xl p-4 mb-4">
                        <div className="font-bold text-sm text-yellow-300 mb-1">🏠 House rules</div>
                        <div className="text-xs text-purple-300 mb-1">Some groups play these. Off unless you turn them on.</div>
                        {houseRuleItems.map((item) => (
                            <RuleToggle
                                key={item.key}
                                label={item.label}
                                emoji={item.emoji}
                                description={item.description}
                                enabled={localRules[item.key]}
                                onChange={(val) => handleChange(item.key, val)}
                            />
                        ))}
                    </div>
                </div>

                {/* Sticky Footer with Buttons */}
                <div className="sticky bottom-0 bg-gradient-to-br from-indigo-900 to-purple-900 p-6 pt-4 border-t border-white/10">
                    <div className="flex gap-3">
                        <button
                            onClick={onClose}
                            className="flex-1 bg-gray-600 hover:bg-gray-500 text-white font-bold py-3 rounded-xl border-b-4 border-gray-800"
                        >
                            Close
                        </button>
                        <button
                            onClick={handleReset}
                            className="flex-1 bg-orange-500 hover:bg-orange-400 text-white font-bold py-3 rounded-xl border-b-4 border-orange-700"
                        >
                            Reset
                        </button>
                        <button
                            onClick={handleSave}
                            className="flex-1 bg-green-500 hover:bg-green-400 text-white font-bold py-3 rounded-xl border-b-4 border-green-700"
                        >
                            Save
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default CustomRulesModal;
export { defaultRules };
