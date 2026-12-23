// core/ruleVariants.ts - The rule settings for offline games, and the ready-made variants players can pick.
//
// Every variant except our own Jack Attack is a documented version of the game. Nothing here is made up:
// where a source leaves something open, the choice is noted beside the rule.
//   Black Jack, Two Four Jacks, Irish Switch, Jacks Twos and Eights, Take Two:
//     https://en.wikipedia.org/wiki/Switch_(card_game)
//   Switch: https://gamerules.com/rules/switch/ and https://cardgames.io/switch/
//   Crazy Eights: https://www.pagat.com/eights/crazy8s.html
import { Rank } from './types';
import type { GameRuleFlags } from './game';

export type VariantId = 'classic' | 'blackjack' | 'switch' | 'twofour' | 'irish' | 'j28' | 'taketwo' | 'crazy8';

// The custom rules are the settings below. Anything else in GameRuleFlags is only set by a variant.
export interface GameRules extends GameRuleFlags {
    variant?: VariantId;         // Set when these are a ready-made variant's rules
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

export const defaultRules: GameRules = {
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

const CUSTOM_KEYS = Object.keys(defaultRules) as (keyof GameRules)[];

/** Just the settings Custom Rules can change, with the standard value for anything missing or unknown. */
export const customPart = (rules: Partial<GameRules>): GameRules => {
    const known = Object.fromEntries(CUSTOM_KEYS.filter(k => typeof rules[k] === typeof defaultRules[k]).map(k => [k, rules[k]]));
    return {
        ...defaultRules,
        ...known,
        queenCover: rules.queenCover === 'any' ? 'any' : 'suit',
        twoDefence: rules.twoDefence === 'jack' ? 'jack' : 'two',
        redJack: rules.redJack === 'one' ? 'one' : 'all',
    };
};

// A saved variant is looked up again by its id, so a later correction to its rules reaches everyone.
const cleanRules = (parsed: Partial<GameRules>): GameRules =>
    RULE_VARIANTS.find(v => v.id === parsed.variant)?.rules ?? customPart(parsed);

export const loadRules = (): GameRules => {
    try {
        const saved = localStorage.getItem(RULES_STORAGE_KEY);
        if (saved) {
            return cleanRules(JSON.parse(saved));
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

export interface RuleVariant {
    id: VariantId;
    name: string;
    emoji: string;
    description: string;
    /** The full rules in plain words, shown before you play. */
    howTo: string[];
    rules: GameRules;
}

// What the documented versions share. Each switches on only the powers its source lists.
const plain: GameRules = {
    ...defaultRules,
    enableBlackJack: false,
    enableSkip: false,
    enableReverse: false,
    enableQueenCover: false,
    multiPlay: false,
};

const LAST_CARD = 'Call “Last card” before you go down to one card, or pick up 2.';
const PLAY_DRAWN = 'If you can’t play, draw a card. You can play it straight away if it fits.';

export const RULE_VARIANTS: RuleVariant[] = [
    {
        id: 'classic', name: 'Jack Attack', emoji: '🃏',
        description: 'Our own street rules, the same as online rooms and the Daily Deck.',
        howTo: [
            'Start with 7 cards. Match the suit or the number.',
            '2: the next player picks up 2, or adds another 2.',
            'Black Jack: pick up 5, or add another Black Jack. A Red Jack cancels it all.',
            '8: the next player misses a go, or passes it on with an 8.',
            'King: reverses play.',
            'Queen: cover her with the same suit or another Queen, or pick up one.',
            'Ace: goes on anything and changes the suit.',
            'You can play more cards of the same number in one go.',
            LAST_CARD,
        ],
        rules: defaultRules,
    },
    {
        id: 'blackjack', name: 'Black Jack', emoji: '🔥',
        description: 'The British pub game. Runs in one suit, and a 7 plays the rest of its suit.',
        howTo: [
            'Start with 7 cards. Match the suit or the number.',
            'Play a run in one go: the next number up or down in the same suit.',
            '2: pick up 2. Answer it with a 2 or a Black Jack. A Red Jack or an Ace cancels it.',
            'Black Jack: pick up 5, or add another Black Jack. A Red Jack cancels one Black Jack.',
            '7: play all your other cards of that suit too.',
            '8: the next player misses a go, unless they have an 8.',
            'Queen: cover her with any card, or pick up one.',
            'King: reverses play.',
            'Ace: goes on anything and changes the suit.',
            LAST_CARD,
        ],
        rules: {
            ...plain, variant: 'blackjack',
            enableBlackJack: true, enableSkip: true, enableReverse: true, enableQueenCover: true,
            sevenRun: true, queenCover: 'any', twoDefence: 'jack', redJack: 'one', redJackRest: 'self',
            wildBlocksTwo: true, suitRuns: true,
        },
    },
    {
        id: 'switch', name: 'Switch', emoji: '🔀',
        description: 'Black Queens swap hands, 10s reverse, and you can’t go out on an Ace.',
        howTo: [
            'Start with 7 cards. Match the suit or the number.',
            'You can play more cards of the same number in one go.',
            '2: the next player picks up 2, or adds another 2.',
            'Black Jack: pick up 5, or add another Black Jack. Each Red Jack cancels one, and you pick up the rest.',
            '7: play all your other cards of that suit too. Powers played after the 7 don’t count.',
            '8: the next player misses a go.',
            '10: reverses play.',
            'Black Queen: swap hands with the player on your left.',
            'Ace: goes on anything and changes the suit. If it’s your last card, you draw one and carry on.',
            LAST_CARD,
        ],
        rules: {
            ...plain, variant: 'switch',
            enableBlackJack: true, enableSkip: true, enableReverse: true, multiPlay: true,
            sevenRun: true, sevenRunPowers: 'none', redJack: 'one', redJackRest: 'self',
            skipAnswer: false, reverseRank: Rank.Ten, blackQueenSwap: true, wildFinishDraws: true,
        },
    },
    {
        id: 'twofour', name: 'Two Four Jacks', emoji: '4️⃣',
        description: 'Bigger pick-ups: a 4 is four cards and a Black Jack is seven.',
        howTo: [
            'Start with 7 cards. Match the suit or the number, one card a go.',
            '2: the next player picks up 2, or adds another 2.',
            '4: the next player picks up 4, or adds another 4.',
            'Black Jack: pick up 7, unless you have a Red Jack to cancel it.',
            '8: the next player misses a go.',
            'Ace: goes on anything and changes the suit.',
            PLAY_DRAWN,
            LAST_CARD,
        ],
        rules: {
            ...plain, variant: 'twofour',
            enableBlackJack: true, enableSkip: true, skipAnswer: false,
            fourPickUp: true, blackJackPickUp: 7, blackJackAnswer: 'red', playDrawn: true,
        },
    },
    {
        id: 'irish', name: 'Irish Switch', emoji: '☘️',
        description: '7s skip, Jacks reverse, and the King of Hearts makes you pick up seven.',
        howTo: [
            'Start with 7 cards. Match the suit or the number.',
            '2: the next player picks up 2, or adds another 2.',
            'King of Hearts: pick up 7, unless you have the 2 of Hearts. That makes it 9 for the next player.',
            '7: the next player misses a go, or passes it on with a 7.',
            'Jack: reverses play. You can play several at once.',
            'Ace: changes the suit, but it has to match like any other card.',
            PLAY_DRAWN,
            LAST_CARD,
        ],
        // Sources differ on the King of Hearts: 7 cards in this one, 5 in another.
        rules: {
            ...plain, variant: 'irish',
            enableSkip: true, enableReverse: true, multiPlay: true, multiRanks: [Rank.Jack],
            skipRank: Rank.Seven, reverseRank: Rank.Jack, wildMatches: true, kingOfHeartsPickUp: 7, playDrawn: true,
        },
    },
    {
        id: 'j28', name: 'Jacks, Twos & Eights', emoji: '🏃',
        description: 'Jacks change the suit, and you can lay long runs and sets in one go.',
        howTo: [
            'Start with 7 cards. Match the suit or the number.',
            'Play runs and sets in one go: the next number up or down in the same suit, or more of the same number.',
            'Jack: goes on anything and changes the suit. Then you can play a card of that suit.',
            '2: the next player picks up 2, or adds another 2.',
            '8: play an 8 too, or miss a go for every 8 played.',
            'Ace of Hearts: pick up 5, unless you have the Ace of Spades to cancel it.',
            'You can’t finish on a Jack, a 2 or an 8.',
            PLAY_DRAWN,
            LAST_CARD,
        ],
        // The source doesn't say what a power card does in the middle of a run: here only the end of the run counts.
        rules: {
            ...plain, variant: 'j28',
            enableSkip: true, skipsAdd: true, multiPlay: true, suitRuns: true,
            wildRank: Rank.Jack, wildPlaysOn: true, aceOfHeartsPickUp: 5, playDrawn: true,
            noFinishRanks: [Rank.Jack, Rank.Two, Rank.Eight],
        },
    },
    {
        id: 'taketwo', name: 'Take Two', emoji: '✌️',
        description: 'Start with five cards, and take two whenever you can’t play.',
        howTo: [
            'Start with 5 cards. Match the suit or the number, one card a go.',
            'If you can’t play, take 2 cards.',
            '2: the next player picks up 2, or adds another 2.',
            '8: the next player misses a go.',
            'Jack: reverses play.',
            'Ace: goes on anything and changes the suit.',
            'You can’t finish on a 2, 8, Jack or Ace.',
            LAST_CARD,
        ],
        // The source lets each group choose whether the Jack reverses or skips.
        rules: {
            ...plain, variant: 'taketwo',
            enableSkip: true, enableReverse: true, skipAnswer: false, reverseRank: Rank.Jack,
            handSize: 5, drawCount: 2, noPowerFinish: true,
        },
    },
    {
        id: 'crazy8', name: 'Crazy Eights', emoji: '🎱',
        description: 'The American classic. An 8 goes on anything and changes the suit.',
        howTo: [
            'Start with 5 cards, or 7 with two players. Match the suit or the number, one card a go.',
            '8: goes on anything and changes the suit.',
            '2: the next player picks up 2, or adds another 2.',
            'Queen: the next player misses a go.',
            'Ace: reverses play. It does nothing with two players.',
            LAST_CARD,
        ],
        rules: {
            ...plain, variant: 'crazy8',
            enableSkip: true, enableReverse: true, skipAnswer: false,
            wildRank: Rank.Eight, skipRank: Rank.Queen, reverseRank: Rank.Ace, reverseTwoPlayers: 'none',
            handSize: 5, twoPlayerHand: 7,
        },
    },
];

/** The ready-made variant in use, or null when the player has made their own mix. */
export const matchVariant = (rules: GameRules): RuleVariant | null =>
    RULE_VARIANTS.find(v => v.id === rules.variant)
    ?? (CUSTOM_KEYS.every(k => rules[k] === defaultRules[k]) ? RULE_VARIANTS[0] : null);

export interface PowerLine { emoji: string; cards: string; does: string; tone?: 'attack' | 'cancel' }

/** The short list of card powers for the menu. */
export const powerLines = (r: GameRules): PowerLine[] => {
    const lines: (PowerLine | false | undefined)[] = [
        r.enableAttack2 && { emoji: '💥', cards: '2', does: '+2' },
        r.fourPickUp && { emoji: '💥', cards: '4', does: '+4' },
        r.enableBlackJack && { emoji: '🔥', cards: 'J♠/♣', does: `+${r.blackJackPickUp ?? 5}`, tone: 'attack' },
        !!r.kingOfHeartsPickUp && { emoji: '🔥', cards: 'K♥', does: `+${r.kingOfHeartsPickUp}`, tone: 'attack' },
        !!r.aceOfHeartsPickUp && { emoji: '🔥', cards: 'A♥', does: `+${r.aceOfHeartsPickUp}`, tone: 'attack' },
        r.sevenRun && { emoji: '7️⃣', cards: '7', does: 'Rest of suit' },
        r.enableQueenCover && { emoji: '👑', cards: 'Q', does: 'Cover' },
        r.blackQueenSwap && { emoji: '👸', cards: 'Q♠/♣', does: 'Swap hands' },
        r.enableReverse && { emoji: '↩️', cards: r.reverseRank ?? 'K', does: 'Reverse' },
        r.enableSkip && { emoji: '🚫', cards: r.skipRank ?? '8', does: 'Miss a go' },
        r.enableAceSuit && { emoji: r.wildRank ? '🎨' : '🅰️', cards: r.wildRank ?? 'A', does: 'Change suit' },
        r.enableBlackJack && { emoji: '🛡️', cards: 'J♥/♦', does: 'Cancel', tone: 'cancel' },
        !!r.kingOfHeartsPickUp && { emoji: '🛡️', cards: '2♥', does: 'Answers K♥', tone: 'cancel' },
        !!r.aceOfHeartsPickUp && { emoji: '🛡️', cards: 'A♠', does: 'Cancels A♥', tone: 'cancel' },
    ];
    return lines.filter((l): l is PowerLine => !!l);
};

// The player's own rules are kept apart from the ones in use, so trying a variant never loses them.
const MY_RULES_KEY = 'jack-attack-my-rules-v1';

export const saveMyRules = (rules: GameRules): void => {
    try {
        localStorage.setItem(MY_RULES_KEY, JSON.stringify(rules));
    } catch (e) {
        console.error('Failed to save rules:', e);
    }
};

export const loadMyRules = (): GameRules | null => {
    try {
        const saved = localStorage.getItem(MY_RULES_KEY);
        if (saved) return cleanRules(JSON.parse(saved));
    } catch (e) {
        console.error('Failed to load rules:', e);
    }
    // Custom rules saved before variants existed become "My rules".
    const current = loadRules();
    if (matchVariant(current)) return null;
    saveMyRules(current);
    return current;
};
