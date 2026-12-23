// ludo-app/LudoApp.tsx - Street Ludo: Ludo for 2-4 players with two dice (or one), against bots or
// pass & play. The players sit at the four corners of the board; the dice live in the corner of
// whoever's go it is.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Colour, COLOURS, DEFAULT_RULES, Difficulty, HOME, LudoMove, LudoPlayer, LudoRules, LudoState, YARD,
  botMove, coloursFor, legalMoves, move, movePath, newGame, roll, rollDice, rollDie, tokenCell,
} from '../core/ludoEngine';
import { track, trackOpen } from '../core/analytics';
import { buzz, isDiceMuted, playBank, playBust, playClick, playRoll, setDiceMuted } from '../dice-app/sounds';
import LegalLinks from '../components/LegalLinks';
import LudoBoard, { BoardEffect, COLOUR_DARK, COLOUR_HEX, COLOUR_LIGHT, COLOUR_NAME, MovingToken } from './LudoBoard';
import Die from './Dice';

const RULES_KEY = 'street-ludo-rules-v1';
const STATS_KEY = 'street-ludo-stats-v1';
const REDUCED_MOTION = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const HOP_MS = REDUCED_MOTION ? 40 : 150;
const ROLL_MS = REDUCED_MOTION ? 150 : 650;
const BOT_MS = REDUCED_MOTION ? 300 : 700;

type Mode = 'bots' | 'local';
interface Stats { played: number; wins: number }
interface LastRoll { player: number; values: number[] }

const load = <T,>(key: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback;
  } catch {
    return fallback;
  }
};
const save = (key: string, value: unknown) => {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage unavailable */ }
};

const useSmallScreen = () => {
  const [small, setSmall] = useState(() => typeof window !== 'undefined' && window.innerWidth < 640);
  useEffect(() => {
    const onResize = () => setSmall(window.innerWidth < 640);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return small;
};

// Which of the rolled dice are used up, given the dice still to play.
const usedFlags = (rolled: number[], left: number[]) => {
  const pool = [...left];
  return rolled.map(v => {
    const i = pool.indexOf(v);
    if (i === -1) return true;
    pool.splice(i, 1);
    return false;
  });
};

// A board mid-game, for the menu art.
const DEMO: LudoState = (() => {
  const g = newGame(COLOURS.map(c => ({ name: c, isBot: true })));
  const pos: number[][] = [[-1, 7, 22, 53], [-1, -1, 4, 30], [12, -1, -1, 56], [-1, 2, 41, -1]];
  g.players.forEach((p, i) => { p.tokens = pos[i]; });
  return g;
})();

const Toggle: React.FC<{ label: string; detail: string; on: boolean; onChange: (v: boolean) => void }> = ({ label, detail, on, onChange }) => (
  <label className="flex items-start justify-between gap-3 py-2 cursor-pointer">
    <span>
      <span className="block font-bold text-sm">{label}</span>
      <span className="block text-xs text-violet-200/80">{detail}</span>
    </span>
    <input type="checkbox" className="sr-only peer" checked={on} onChange={e => onChange(e.target.checked)} />
    <span aria-hidden="true" className={`shrink-0 mt-0.5 w-11 h-6 rounded-full p-0.5 transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-amber-300 ${on ? 'bg-emerald-500' : 'bg-white/20'}`}>
      <span className={`block w-5 h-5 rounded-full bg-white transition-transform ${on ? 'translate-x-5' : ''}`} />
    </span>
  </label>
);

interface CornerProps {
  colour: Colour;
  player?: LudoPlayer;
  active: boolean;
  right?: boolean;
  dice: React.ReactNode;
}

const Corner: React.FC<CornerProps> = ({ colour, player, active, right, dice }) => {
  if (!player) return <div aria-hidden="true" />;
  const home = player.tokens.filter(t => t === HOME).length;
  return (
    <div
      className={`relative flex items-center gap-1.5 sm:gap-3 rounded-2xl px-1.5 py-1.5 sm:px-3 sm:py-2 border-2 transition-all duration-300 ${right ? 'flex-row-reverse text-right' : ''} ${active ? 'bg-white/[0.14]' : 'bg-white/[0.05] border-white/10'}`}
      style={active ? { borderColor: COLOUR_HEX[colour], boxShadow: `0 0 22px ${COLOUR_HEX[colour]}88` } : undefined}
    >
      <div
        className={`shrink-0 w-8 h-8 sm:w-12 sm:h-12 rounded-full grid place-items-center text-base sm:text-2xl border-[3px] border-white/90 ${active ? 'ludo-pop' : ''}`}
        style={{ background: `radial-gradient(circle at 35% 30%, ${COLOUR_LIGHT[colour]}, ${COLOUR_HEX[colour]} 55%, ${COLOUR_DARK[colour]})` }}
        aria-hidden="true"
      >
        {player.isBot ? '🤖' : '😎'}
      </div>
      <div className="min-w-0 flex-1">
        <div className="font-display font-black text-[13px] sm:text-base leading-tight truncate">{player.name}</div>
        <div className={`flex gap-0.5 sm:gap-1 mt-1 ${right ? 'justify-end' : ''}`} aria-label={`${home} of 4 tokens home`} role="img">
          {player.tokens.map((t, i) => (
            <span key={i} className="shrink-0 w-2 h-2 sm:w-3 sm:h-3 rounded-full border-2"
              style={{
                borderColor: t === YARD ? 'rgba(255,255,255,0.25)' : COLOUR_HEX[colour],
                background: t === HOME ? COLOUR_HEX[colour] : 'transparent',
              }} />
          ))}
        </div>
      </div>
      <div className={`shrink-0 flex gap-1 sm:gap-2 ${right ? 'flex-row-reverse' : ''}`}>{dice}</div>
    </div>
  );
};

const Confetti: React.FC = () => {
  const pieces = useMemo(() => Array.from({ length: 46 }, (_, i) => ({
    left: Math.random() * 100,
    delay: Math.random() * 1.2,
    duration: 2.2 + Math.random() * 1.8,
    colour: [COLOUR_HEX.red, COLOUR_HEX.green, COLOUR_HEX.yellow, COLOUR_HEX.blue, '#ffffff'][i % 5],
    size: 6 + Math.random() * 6,
    turn: Math.random() * 360,
  })), []);
  if (REDUCED_MOTION) return null;
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl" aria-hidden="true">
      {pieces.map((p, i) => (
        <span key={i} className="ludo-confetti absolute top-0 rounded-sm"
          style={{ left: `${p.left}%`, width: p.size, height: p.size * 1.6, background: p.colour, animationDelay: `${p.delay}s`, animationDuration: `${p.duration}s`, transform: `rotate(${p.turn}deg)` }} />
      ))}
    </div>
  );
};

const LudoApp: React.FC = () => {
  const [screen, setScreen] = useState<'home' | 'play'>('home');
  const [mode, setMode] = useState<Mode>('bots');
  const [count, setCount] = useState(4);
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [rules, setRules] = useState<LudoRules>(() => load(RULES_KEY, DEFAULT_RULES));
  const [stats, setStats] = useState<Stats>(() => load(STATS_KEY, { played: 0, wins: 0 }));
  const [state, setState] = useState<LudoState | null>(null);
  const [rolling, setRolling] = useState(false);
  const [rollFaces, setRollFaces] = useState<number[]>([]);
  const [lastRoll, setLastRoll] = useState<LastRoll | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [moving, setMoving] = useState<MovingToken | null>(null);
  const [effects, setEffects] = useState<BoardEffect[]>([]);
  const [muted, setMuted] = useState(isDiceMuted());
  const small = useSmallScreen();
  const busy = rolling || !!moving;
  const recorded = useRef(false);
  const effectId = useRef(0);

  useEffect(() => { trackOpen('ludo'); }, []);
  useEffect(() => save(RULES_KEY, rules), [rules]);

  const start = () => {
    playClick();
    const colours = coloursFor(count);
    const seats = colours.map((c, i) => mode === 'bots'
      ? { name: i === 0 ? 'You' : `${COLOUR_NAME[c]} Bot`, isBot: i > 0 }
      : { name: COLOUR_NAME[c], isBot: false });
    recorded.current = false;
    setLastRoll(null);
    setPicked(null);
    setEffects([]);
    setState(newGame(seats, difficulty, rules));
    setScreen('play');
    track('game_start', 'ludo', `${mode}-${count}${mode === 'bots' ? `-${difficulty}` : ''}${rules.twoDice ? '' : '-onedie'}`);
  };

  const addEffect = (cell: [number, number], kind: BoardEffect['kind']) => {
    const id = ++effectId.current;
    setEffects(e => [...e, { id, cell, kind }]);
    window.setTimeout(() => setEffects(e => e.filter(x => x.id !== id)), 1000);
  };

  // Roll with a short tumble, then hand the values to the engine.
  const doRoll = useCallback(() => {
    if (!state || state.phase !== 'roll' || busy) return;
    const values = rollDice(state.rules);
    const player = state.current;
    setRolling(true);
    setPicked(null);
    playRoll();
    setRollFaces(values.map(() => rollDie()));
    const faces = window.setInterval(() => setRollFaces(values.map(() => rollDie())), 80);
    window.setTimeout(() => {
      clearInterval(faces);
      setRolling(false);
      setLastRoll({ player, values });
      setState(s => (s ? roll(s, values) : s));
      if (values.every(v => v === 6)) buzz([30, 40, 30]);
    }, ROLL_MS);
  }, [state, busy]);

  // Move a token with one die: hop it square by square, then apply the move.
  const doMove = useCallback((token: number, die: number) => {
    if (!state || state.phase !== 'move' || busy) return;
    const p = state.players[state.current];
    const from = p.tokens[token];
    const m: LudoMove | undefined = legalMoves(state, die).find(x => x.from === from);
    if (!m) return;
    const next = move(state, token, die);
    const cells = movePath(p.colour, token, from, m.to);
    let i = 0;
    setPicked(null);
    setMoving({ player: state.current, token, cell: cells[0] });
    playClick();
    const hop = window.setInterval(() => {
      i++;
      if (i < cells.length) {
        setMoving({ player: state.current, token, cell: cells[i] });
        playClick();
        return;
      }
      clearInterval(hop);
      setMoving(null);
      setState(next);
      if (m.captures.length) { addEffect(tokenCell(p.colour, m.to, token), 'capture'); playBust(); buzz([40, 40, 80]); }
      else if (m.to === HOME) { addEffect(tokenCell(p.colour, HOME, token), 'home'); playBank(40); }
    }, HOP_MS);
  }, [state, busy]);

  const current = state?.players[state.current];
  const allMoves = useMemo(() => (state && state.phase === 'move' ? legalMoves(state) : []), [state]);
  // The die you're moving with: the one you tapped, or else the first die that has a move.
  const activeDie = useMemo(() => {
    if (!state || state.phase !== 'move') return null;
    if (picked !== null && state.dice.includes(picked) && allMoves.some(m => m.die === picked)) return picked;
    return allMoves[0]?.die ?? null;
  }, [state, picked, allMoves]);
  const movable = useMemo(() => new Set(allMoves.filter(m => m.die === activeDie).map(m => m.token)), [allMoves, activeDie]);
  const humanTurn = !!current && !current.isBot && state?.phase !== 'over';

  const onToken = (token: number) => {
    if (!state || activeDie === null) return;
    const from = state.players[state.current].tokens[token];
    const withActive = allMoves.find(m => m.from === from && m.die === activeDie);
    const any = withActive ?? allMoves.find(m => m.from === from);
    if (any) doMove(token, any.die);
  };

  // Bots roll and move by themselves; a human with only one possible move gets it made for them.
  useEffect(() => {
    if (!state || state.phase === 'over' || busy || !current) return;
    if (current.isBot) {
      const t = window.setTimeout(() => {
        if (state.phase === 'roll') doRoll();
        else {
          const choice = botMove(state);
          if (choice) doMove(choice.token, choice.die);
        }
      }, BOT_MS);
      return () => clearTimeout(t);
    }
    if (state.phase === 'move' && allMoves.length === 1) {
      const t = window.setTimeout(() => doMove(allMoves[0].token, allMoves[0].die), 500);
      return () => clearTimeout(t);
    }
  }, [state, busy, current, allMoves, doRoll, doMove]);

  // Keyboard: space or Enter rolls.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (screen !== 'play' || !humanTurn || state?.phase !== 'roll') return;
      if ((e.key === ' ' || e.key === 'Enter') && (e.target as HTMLElement)?.tagName !== 'BUTTON') { e.preventDefault(); doRoll(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [screen, humanTurn, state?.phase, doRoll]);

  // Record the result once.
  useEffect(() => {
    if (!state || state.phase !== 'over' || recorded.current) return;
    recorded.current = true;
    if (mode === 'bots') {
      const won = state.winner === 0;
      const nextStats = { played: stats.played + 1, wins: stats.wins + (won ? 1 : 0) };
      setStats(nextStats);
      save(STATS_KEY, nextStats);
      track('game_end', 'ludo', `${won ? 'win' : 'loss'}-${difficulty}`);
    } else {
      track('game_end', 'ludo', 'local');
    }
    playBank(120);
  }, [state, mode, stats, difficulty]);

  const toggleMute = () => { const v = !muted; setDiceMuted(v); setMuted(v); if (!v) playClick(); };

  const header = (
    <header className="w-full max-w-5xl mx-auto px-4 sm:px-6 pt-3 sm:pt-4 flex items-center justify-between gap-3">
      {screen === 'play' ? (
        <button onClick={() => { playClick(); setScreen('home'); }} className="text-sm font-bold text-violet-100 hover:text-white">← Menu</button>
      ) : (
        <a href="/" className="text-sm font-bold text-violet-100 hover:text-white">← All Games</a>
      )}
      <div className="flex items-center gap-2">
        <a href="/ludo-rules/" className="text-sm font-bold text-violet-100 hover:text-white px-2">How to play</a>
        <button onClick={toggleMute} aria-label={muted ? 'Turn sound on' : 'Turn sound off'} className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-lg">
          {muted ? '🔇' : '🔊'}
        </button>
      </div>
    </header>
  );

  const shell = (children: React.ReactNode, footer = true) => (
    <div className="ludo-bg min-h-screen text-white flex flex-col">
      {header}
      <main className="flex-1 w-full max-w-6xl mx-auto px-3 sm:px-6 py-3 sm:py-4 flex items-center justify-center">{children}</main>
      {footer && <LegalLinks rules="/ludo-rules/" />}
    </div>
  );

  if (screen === 'home' || !state || !current) {
    const choice = (on: boolean) => `flex-1 py-2.5 rounded-xl font-bold text-sm border-2 transition-colors ${on ? 'bg-amber-400 text-slate-950 border-amber-300 shadow-[0_4px_14px_rgba(251,191,36,0.35)]' : 'bg-white/5 border-white/15 text-violet-100 hover:bg-white/10'}`;
    return shell(
      <div className="w-full grid lg:grid-cols-2 gap-6 lg:gap-14 items-center">
        <div className="flex flex-col items-center lg:items-start text-center lg:text-left">
          <div className="w-56 sm:w-72 lg:w-[420px] aspect-square -rotate-6 drop-shadow-[0_24px_40px_rgba(0,0,0,0.55)] mb-5 lg:mb-8 ludo-float-slow">
            <LudoBoard state={DEMO} decorative />
          </div>
          <h1 className="font-display text-5xl sm:text-6xl lg:text-7xl font-black leading-none mb-3">
            <span className="text-amber-300">Street</span> Ludo
          </h1>
          <p className="text-base sm:text-lg text-violet-100 font-semibold max-w-md">
            Two dice, four tokens, no mercy. Roll a 6 to get out, knock rivals back to the yard and race everyone home.
          </p>
          {stats.played > 0 && (
            <p className="mt-3 text-sm text-violet-200/80 font-semibold">🏆 You've won {stats.wins} of {stats.played} game{stats.played === 1 ? '' : 's'} against the bots.</p>
          )}
        </div>
        <div className="bg-white/[0.07] backdrop-blur border border-white/15 rounded-3xl p-5 sm:p-6 shadow-2xl w-full max-w-md mx-auto">
          <div className="text-xs font-black uppercase tracking-widest text-violet-200/80 mb-2">Play</div>
          <div className="flex gap-2 mb-4" role="radiogroup" aria-label="Who plays">
            <button role="radio" aria-checked={mode === 'bots'} onClick={() => setMode('bots')} className={choice(mode === 'bots')}>🤖 vs Bots</button>
            <button role="radio" aria-checked={mode === 'local'} onClick={() => setMode('local')} className={choice(mode === 'local')}>👫 Pass &amp; Play</button>
          </div>
          <div className="text-xs font-black uppercase tracking-widest text-violet-200/80 mb-2">Players</div>
          <div className="flex gap-2 mb-4" role="radiogroup" aria-label="Number of players">
            {[2, 3, 4].map(n => (
              <button key={n} role="radio" aria-checked={count === n} onClick={() => setCount(n)} className={choice(count === n)}>{n}</button>
            ))}
          </div>
          {mode === 'bots' && (
            <>
              <div className="text-xs font-black uppercase tracking-widest text-violet-200/80 mb-2">Bots</div>
              <div className="flex gap-2 mb-4" role="radiogroup" aria-label="Bot difficulty">
                {(['easy', 'medium', 'hard'] as Difficulty[]).map(d => (
                  <button key={d} role="radio" aria-checked={difficulty === d} onClick={() => setDifficulty(d)} className={choice(difficulty === d)}>
                    {d === 'easy' ? '🌟 Easy' : d === 'medium' ? '🔥 Medium' : '💀 Hard'}
                  </button>
                ))}
              </div>
            </>
          )}
          <details className="mb-4 rounded-xl bg-black/20 px-3 py-1">
            <summary className="cursor-pointer py-2 text-sm font-bold text-violet-100">⚙️ House rules</summary>
            <Toggle label="Two dice" detail="Street style: use each die on its own. A double 6 rolls again. Off: classic one die." on={rules.twoDice} onChange={v => setRules({ ...rules, twoDice: v })} />
            <Toggle label="Safe squares" detail="Nobody can be captured on a start square or a ★ star." on={rules.safeSquares} onChange={v => setRules({ ...rules, safeSquares: v })} />
            <Toggle label="Bonus rolls" detail="Capturing, or getting a token home, earns another roll." on={rules.bonusRolls} onChange={v => setRules({ ...rules, bonusRolls: v })} />
            <Toggle label="Blockades" detail="Two of your tokens on one square can't be captured or passed." on={rules.blockades} onChange={v => setRules({ ...rules, blockades: v })} />
          </details>
          <button onClick={start} className="w-full bg-gradient-to-b from-emerald-400 to-emerald-600 hover:from-emerald-300 hover:to-emerald-500 text-white font-display font-black text-xl py-4 rounded-2xl border-b-4 border-emerald-800 shadow-xl active:translate-y-1 active:border-b-0">
            PLAY ▶
          </button>
        </div>
      </div>
    );
  }

  const colour = COLOUR_HEX[current.colour];
  const dieSize = small ? 30 : 40;
  const byColour = (c: Colour) => {
    const i = state.players.findIndex(p => p.colour === c);
    return i === -1 ? null : i;
  };

  const diceFor = (pi: number) => {
    const active = pi === state.current && state.phase !== 'over';
    const mine = lastRoll && lastRoll.player === pi ? lastRoll.values : null;
    if (active && rolling) return rollFaces.map((v, i) => <Die key={i} value={v} accent={colour} rolling size={dieSize} delay={i * 60} />);
    if (active && state.phase === 'move') {
      const used = usedFlags(state.rolled, state.dice);
      const selectedIndex = state.rolled.findIndex((v, i) => !used[i] && v === activeDie);
      return state.rolled.map((v, i) => {
        const usable = !used[i] && allMoves.some(m => m.die === v);
        const selected = i === selectedIndex;
        return humanTurn && usable && !busy ? (
          <button key={i} onClick={() => { playClick(); setPicked(v); }} aria-label={`Move with the ${v}`} aria-pressed={selected} className="rounded-lg">
            <Die value={v} accent={colour} selected={selected} size={dieSize} />
          </button>
        ) : <Die key={i} value={v} accent={colour} used={used[i] || !usable} selected={selected && !current.isBot} size={dieSize} />;
      });
    }
    if (active && state.phase === 'roll') {
      const faces = mine ?? Array(state.rules.twoDice ? 2 : 1).fill(null);
      const dice = faces.map((v: number | null, i: number) => <Die key={i} value={v} accent={colour} size={dieSize} />);
      return humanTurn ? (
        <button onClick={doRoll} disabled={busy} aria-label="Roll the dice" className="flex gap-1 sm:gap-2 rounded-xl ludo-nudge">{dice}</button>
      ) : dice;
    }
    // Someone else's last roll stays on show, faded.
    return mine ? mine.map((v, i) => <Die key={i} value={v} accent={COLOUR_HEX[state.players[pi].colour]} used size={dieSize} />) : null;
  };

  const corner = (c: Colour, right = false) => {
    const pi = byColour(c);
    return (
      <Corner colour={c} player={pi === null ? undefined : state.players[pi]} active={pi === state.current && state.phase !== 'over'} right={right} dice={pi === null ? null : diceFor(pi)} />
    );
  };

  const prompt = state.phase === 'over'
    ? ''
    : current.isBot
      ? `${current.name} is ${state.phase === 'roll' ? 'rolling' : 'thinking'}…`
      : state.phase === 'roll'
        ? (mode === 'local' ? `${current.name}: tap the dice to roll` : 'Tap the dice to roll')
        : allMoves.length > 1
          ? (state.dice.length > 1 && new Set(state.dice).size > 1 ? `Tap a glowing token to move ${activeDie} · tap the other die to switch` : `Tap a glowing token to move ${activeDie}`)
          : 'Moving…';

  const winner = state.winner !== null ? state.players[state.winner] : null;
  const lost = mode === 'bots' && state.winner !== 0;

  return shell(
    <div className="w-full mx-auto flex flex-col gap-2 sm:gap-3" style={{ maxWidth: 'min(96vw, calc(100dvh - 300px), 660px)', minWidth: 'min(96vw, 300px)' }}>
      <div className="grid grid-cols-2 gap-2 sm:gap-3">{corner('red')}{corner('green', true)}</div>
      <div className="relative w-full aspect-square">
        <LudoBoard state={state} movable={humanTurn ? movable : new Set()} moving={moving} effects={effects} onToken={onToken} />
        {winner && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/55 rounded-2xl ludo-fade-in">
            {!lost && <Confetti />}
            <div className="relative bg-slate-900/95 border-4 rounded-3xl p-6 text-center max-w-xs mx-4 shadow-2xl ludo-pop" style={{ borderColor: COLOUR_HEX[winner.colour] }}>
              <div className="text-6xl mb-2" aria-hidden="true">{lost ? '😤' : '🏆'}</div>
              <h2 className="font-display text-3xl font-black text-amber-300 mb-1">{state.message}</h2>
              <p className="text-sm text-violet-200 mb-5">{lost ? 'So close. Run it back?' : 'All four tokens home.'}</p>
              <div className="flex flex-col gap-2">
                <button onClick={start} className="bg-gradient-to-b from-emerald-400 to-emerald-600 font-black py-3 rounded-xl border-b-4 border-emerald-800">Play again ↺</button>
                <button onClick={() => { playClick(); setScreen('home'); }} className="bg-white/10 hover:bg-white/20 font-bold py-2.5 rounded-xl">Change setup</button>
              </div>
            </div>
          </div>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2 sm:gap-3">{corner('blue')}{corner('yellow', true)}</div>
      <div className="flex items-center gap-3 rounded-2xl bg-black/25 border border-white/10 px-3 py-2 min-h-[3.25rem]">
        <span className="w-3 h-3 rounded-full shrink-0 border-2 border-white" style={{ background: colour }} aria-hidden="true" />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-bold text-white leading-snug" aria-live="polite">{state.message}</p>
          {prompt && <p className="text-xs text-violet-200/80 font-semibold">{prompt}</p>}
        </div>
        {humanTurn && state.phase === 'roll' && (
          <button
            onClick={doRoll}
            disabled={busy}
            className="shrink-0 font-display font-black text-base sm:text-lg px-5 py-2.5 rounded-xl border-b-4 text-white shadow-lg active:translate-y-0.5 disabled:opacity-60"
            style={{ background: `linear-gradient(180deg, ${COLOUR_LIGHT[current.colour]}, ${colour})`, borderColor: COLOUR_DARK[current.colour] }}
          >
            ROLL
          </button>
        )}
      </div>
    </div>,
    false,
  );
};

export default LudoApp;
