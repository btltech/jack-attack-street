// core/themes.ts - Card Skins and Table Themes

export interface CardTheme {
    id: string;
    name: string;
    emoji: string;
    description: string;
    cardBackStyle: string; // CSS background property
    cardBackColor: string; // CSS backgroundColor
    cardFaceStyle: string; // Additional Tailwind classes
    tableBackground: string; // Tailwind gradient classes
    unlockCondition?: string; // How to unlock (if locked by default)
    isDefault?: boolean;
}

// A card back: a lattice of diamonds in `line` over a lit `base` colour, with a monogram-sized centre glow.
const cardBack = (base: string, light: string, dark: string, line: string): string => {
    const svg =
        `<svg xmlns='http://www.w3.org/2000/svg' width='18' height='18'>` +
        `<path d='M9 0 18 9 9 18 0 9Z' fill='none' stroke='${line}' stroke-width='1.1'/>` +
        `<circle cx='9' cy='9' r='1.4' fill='${line}'/></svg>`;
    return `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}") 0 0 / 18px 18px, ` +
        `radial-gradient(120% 90% at 50% 18%, ${light} 0%, ${base} 55%, ${dark} 100%)`;
};

// Define available themes
export const themes: CardTheme[] = [
    {
        id: 'classic',
        name: 'Classic Street',
        emoji: '💙',
        description: 'Night street, navy and gold',
        cardBackStyle: cardBack('#16306b', '#2347a0', '#0b1a42', 'rgba(255,205,110,0.5)'),
        cardBackColor: '#16306b',
        cardFaceStyle: 'bg-stone-50',
        tableBackground: 'from-stone-950 via-[#18121f] to-slate-950',
        isDefault: true,
    },
    {
        id: 'dark',
        name: 'Midnight Dark',
        emoji: '🌙',
        description: 'Ultra-high contrast obsidian',
        cardBackStyle: cardBack('#10141f', '#1d2535', '#05070c', 'rgba(148,163,184,0.38)'),
        cardBackColor: '#10141f',
        cardFaceStyle: 'bg-slate-900 text-white',
        tableBackground: 'from-zinc-950 via-neutral-900 to-black',
    },
    {
        id: 'neon',
        name: 'Neon Nights',
        emoji: '🌈',
        description: 'Deep cyberpunk contrast',
        cardBackStyle: cardBack('#5b1a8a', '#a21caf', '#1b0b3a', 'rgba(103,232,249,0.6)'),
        cardBackColor: '#3b0f66',
        cardFaceStyle: 'bg-slate-950 text-white border-2 border-cyan-400',
        tableBackground: 'from-slate-950 via-fuchsia-950 to-indigo-950',
        unlockCondition: 'Win 10 games',
    },
    {
        id: 'vintage',
        name: 'Vintage Casino',
        emoji: '🎰',
        description: 'Classic deep casino felt',
        cardBackStyle: cardBack('#7a1f12', '#a93a22', '#3f0d07', 'rgba(250,214,140,0.55)'),
        cardBackColor: '#7a1f12',
        cardFaceStyle: 'bg-amber-50 border-amber-800',
        tableBackground: 'from-emerald-950 via-green-950 to-slate-950',
        unlockCondition: 'Win 25 games',
    },
    {
        id: 'zen',
        name: 'Zen Garden',
        emoji: '🎋',
        description: 'Deep calm emerald felt',
        cardBackStyle: cardBack('#0b5a45', '#14805f', '#05301f', 'rgba(167,243,208,0.45)'),
        cardBackColor: '#0b5a45',
        cardFaceStyle: 'bg-emerald-50 border-emerald-700',
        tableBackground: 'from-teal-950 via-emerald-950 to-slate-950',
        unlockCondition: 'Complete Pacifist challenge',
    },
    {
        id: 'gold',
        name: 'Royal Gold',
        emoji: '👑',
        description: 'Regal deep gold & espresso',
        cardBackStyle: cardBack('#5a3410', '#8a5a1c', '#24130a', 'rgba(252,211,77,0.6)'),
        cardBackColor: '#5a3410',
        cardFaceStyle: 'bg-amber-50 border-2 border-amber-600',
        tableBackground: 'from-stone-950 via-amber-950 to-slate-950',
        unlockCondition: 'Complete Perfect Game challenge',
    },
];

const THEME_STORAGE_KEY = 'jack-attack-theme';
const UNLOCKS_STORAGE_KEY = 'jack-attack-unlocks';

// Get the current theme
export const getCurrentTheme = (): CardTheme => {
    try {
        const savedId = localStorage.getItem(THEME_STORAGE_KEY);
        if (savedId) {
            const theme = themes.find(t => t.id === savedId);
            if (theme && isThemeUnlocked(theme.id)) {
                return theme;
            }
        }
    } catch (e) {
        console.error('Failed to load theme:', e);
    }
    return themes.find(t => t.isDefault) || themes[0];
};

// Set the current theme
export const setCurrentTheme = (themeId: string): boolean => {
    if (!isThemeUnlocked(themeId)) {
        return false;
    }
    try {
        localStorage.setItem(THEME_STORAGE_KEY, themeId);
        return true;
    } catch (e) {
        console.error('Failed to save theme:', e);
        return false;
    }
};

// Get unlocked theme IDs
export const getUnlockedThemes = (): string[] => {
    try {
        const saved = localStorage.getItem(UNLOCKS_STORAGE_KEY);
        if (saved) {
            return JSON.parse(saved);
        }
    } catch (e) {
        console.error('Failed to load unlocks:', e);
    }
    // Default unlocked themes
    return ['classic', 'dark'];
};

// Check if a theme is unlocked
export const isThemeUnlocked = (themeId: string): boolean => {
    const unlocked = getUnlockedThemes();
    return unlocked.includes(themeId);
};

// Unlock a theme
export const unlockTheme = (themeId: string): void => {
    const unlocked = getUnlockedThemes();
    if (!unlocked.includes(themeId)) {
        unlocked.push(themeId);
        try {
            localStorage.setItem(UNLOCKS_STORAGE_KEY, JSON.stringify(unlocked));
        } catch (e) {
            console.error('Failed to save unlocks:', e);
        }
    }
};

// Get all themes with unlock status
export const getThemesWithStatus = (): Array<CardTheme & { unlocked: boolean }> => {
    const unlocked = getUnlockedThemes();
    return themes.map(theme => ({
        ...theme,
        unlocked: unlocked.includes(theme.id),
    }));
};
