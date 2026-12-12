// ludo-app/Dice.tsx - A chunky 3D-looking die. It tumbles while rolling, dims once used, and shows a
// ring in the player's colour when it is the die you're about to move with.
import React from 'react';

const PIPS: Record<number, [number, number][]> = {
  1: [[1, 1]], 2: [[0, 0], [2, 2]], 3: [[0, 0], [1, 1], [2, 2]], 4: [[0, 0], [0, 2], [2, 0], [2, 2]],
  5: [[0, 0], [0, 2], [1, 1], [2, 0], [2, 2]], 6: [[0, 0], [0, 2], [1, 0], [1, 2], [2, 0], [2, 2]],
};

interface DieProps {
  value: number | null;
  accent: string;
  rolling?: boolean;
  used?: boolean;
  selected?: boolean;
  size?: number;
  delay?: number;
}

export const Die: React.FC<DieProps> = ({ value, accent, rolling, used, selected, size = 46, delay = 0 }) => {
  const pip = Math.round(size * 0.17);
  return (
    <span
      className={`relative inline-grid grid-cols-3 grid-rows-3 rounded-[22%] transition-all duration-200 ${rolling ? 'ludo-tumble' : ''} ${used ? 'opacity-35 scale-90' : ''}`}
      style={{
        width: size,
        height: size,
        padding: size * 0.16,
        background: 'linear-gradient(145deg, #ffffff 0%, #f1f5f9 55%, #d7dde6 100%)',
        boxShadow: `0 ${size * 0.08}px 0 #94a3b8, 0 ${size * 0.18}px ${size * 0.3}px rgba(0,0,0,0.45)${selected ? `, 0 0 0 3px ${accent}, 0 0 16px ${accent}` : ''}`,
        animationDelay: `${delay}ms`,
      }}
    >
      {(PIPS[value ?? 0] ?? []).map(([r, c], i) => (
        <span
          key={i}
          className="rounded-full place-self-center"
          style={{
            width: pip,
            height: pip,
            gridRow: r + 1,
            gridColumn: c + 1,
            background: value === 6 ? `radial-gradient(circle at 35% 30%, #fff8, ${accent} 45%)` : 'radial-gradient(circle at 35% 30%, #64748b, #0f172a 55%)',
          }}
        />
      ))}
    </span>
  );
};

export default Die;
