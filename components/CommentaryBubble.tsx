// components/CommentaryBubble.tsx - Speech bubble for bot trash talk
import React, { useEffect, useState } from 'react';
import { Commentary } from '../core/commentary';

interface CommentaryBubbleProps {
    commentary: Commentary;
    position: 'top' | 'left' | 'right';
    onComplete: () => void;
}

const CommentaryBubble: React.FC<CommentaryBubbleProps> = ({ commentary, position, onComplete }) => {
    const [isVisible, setIsVisible] = useState(true);

    useEffect(() => {
        const timer = setTimeout(() => {
            setIsVisible(false);
            setTimeout(onComplete, 300); // Wait for fade out
        }, 2000);
        return () => clearTimeout(timer);
    }, [onComplete]);

    // Position styles
    const positionStyles: Record<string, string> = {
        top: 'top-[4.5rem] sm:top-[4.75rem] right-[calc(50%+4.25rem)]',
        left: 'left-28 top-[45%]',
        right: 'right-28 top-[45%]',
    };

    return (
        <div
            className={`absolute ${positionStyles[position]} z-[90] pointer-events-none transition-all duration-300 ${isVisible ? 'opacity-100 scale-100' : 'opacity-0 scale-90'
                }`}
        >
            <div className="relative bg-white text-black px-2.5 py-1.5 rounded-xl shadow-xl border-2 border-yellow-400 max-w-[6.75rem] sm:max-w-[12rem]">
                {/* Speech bubble tail */}
                <div className={`absolute w-2.5 h-2.5 bg-white border-yellow-400 top-1/2 -translate-y-1/2 rotate-45 ${position === 'left' ? '-left-[6px] border-b-2 border-l-2' : '-right-[6px] border-t-2 border-r-2'
                    }`} />

                <div className="flex items-center gap-1.5">
                    <span className="text-base hidden sm:inline">{commentary.emoji}</span>
                    <span className="font-black text-[11px] sm:text-sm leading-tight">{commentary.text}</span>
                </div>
            </div>
        </div>
    );
};

export default CommentaryBubble;
