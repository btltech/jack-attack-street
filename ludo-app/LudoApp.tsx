// ludo-app/LudoApp.tsx - Street Ludo: classic Ludo for 2-4 players, against bots or pass & play.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_RULES, Difficulty, HOME, LudoRules, LudoState, YARD, botMove, coloursFor, legalMoves, move, movePath, newGame, roll, rollDie,
} from '../core/ludoEngine';
import { track, trackOpen } from '../core/analytics';
import { buzz, isDiceMuted, playBank, playBust, playClick, playRoll, setDiceMuted } from '../dice-app/sounds';
import LegalLinks from '../components/LegalLinks';
import LudoBoard, { COLOUR_HEX, COLOUR_NAME, MovingToken } from './LudoBoard';

const RULES_KEY = 'street-ludo-rules-v1';
const STATS_KEY = 'street-ludo-stats-v1';
const REDUCED_MOTION = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const HOP_MS = REDUCED_MOTION ? 40 : 130;
const ROLL_MS = REDUCED_MOTION ? 150 : 520;
const BOT_MS = REDUCED_MOTION ? 250 : 650;

type Mode = 'bots' | 'local';
interface Stats { played: number; wins: number }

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

const PIPS: Record<number, [number, number][]> = {
  1: [[1, 1]], 2: [[0, 0], [2, 2]], 3: [[0, 0], [1, 1], [2, 2]], 4: [[0, 0], [0, 2], [2, 0], [2, 2]],
  5: [[0, 0], [0, 2], [1, 1], [2, 0], [2, 2]], 6: [[0, 0], [0, 2], [1, 0], [1, 2], [2, 0], [2, 2]],
};

const Die: React.FC<{ value: number | null; rolling: boolean; colour: string }> = ({ value, rolling, colour }) => (
  <div
    className={`w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-white grid grid-cols-3 grid-rows-3 p-2.5 sm:p-3 shadow-[0_6px_0_#94a3b8,0_14px_24px_rgba(0,0,0,0.45)] ${rolling ? 'animate-[ludo-shake_0.18s_linear_infinite]' : ''}`}
    aria-label={value ? `Die shows ${value}` : 'Die'}
    role="img"
  >
    {(PIPS[value ?? 0] ?? []).map(([r, c], i) => (
      <span key={i} className="rounded-full place-self-center w-2.5 h-2.5 sm:w-3 sm:h-3" style={{ gridRow: r + 1, gridColumn: c + 1, background: value === 6 ? colour : '#0f172a' }} />
    ))}
  </div>
);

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

const LudoApp: React.FC = () => {
  const [screen, setScreen] = useState<'home' | 'play'>('home');
  const [mode, setMode] = useState<Mode>('bots');
  const [count, setCount] = useState(4);
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [rules, setRules] = useState<LudoRules>(() => load(RULES_KEY, DEFAULT_RULES));
  const [stats, setStats] = useState<Stats>(() => load(STATS_KEY, { played: 0, wins: 0 }));
  const [state, setState] = useState<LudoState | null>(null);
  const [rolling, setRolling] = useState(false);
  const [rollFace, setRollFace] = useState<number | null>(null);
  const [moving, setMoving] = useState<MovingToken | null>(null);
  const [muted, setMuted] = useState(isDiceMuted());
  const busy = rolling || !!moving;
  const recorded = useRef(false);

  useEffect(() => { trackOpen('ludo'); }, []);
  useEffect(() => save(RULES_KEY, rules), [rules]);

  const start = () => {
    playClick();
    const colours = coloursFor(count);
    const seats = colours.map((c, i) => mode === 'bots'
      ? { name: i === 0 ? 'You' : `${COLOUR_NAME[c]} Bot`, isBot: i > 0 }
      : { name: COLOUR_NAME[c], isBot: false });
    recorded.current = false;
    setState(newGame(seats, difficulty, rules));
    setScreen('play');
    track('game_start', 'ludo', `${mode}-${count}${mode === 'bots' ? `-${difficulty}` : ''}`);
  };

  // Roll with a short shake, then hand the value to the engine.
  const doRoll = useCallback(() => {
    if (!state || state.phase !== 'roll' || busy) return;
    const value = rollDie();
    setRolling(true);
    playRoll();
    const faces = window.setInterval(() => setRollFace(rollDie()), 70);
    window.setTimeout(() => {
      clearInterval(faces);
      setRollFace(null);
      setRolling(false);
      setState(s => (s ? roll(s, value) : s));
      if (value === 6) buzz(30);
    }, ROLL_MS);
  }, [state, busy]);

  // Move a token: hop it square by square, then apply the move.
  const doMove = useCallback((token: number) => {
    if (!state || state.phase !== 'move' || busy) return;
    const p = state.players[state.current];
    const from = p.tokens[token];
    const m = legalMoves(state).find(x => x.from === from);
    if (!m) return;
    const next = move(state, token);
    const cells = movePath(p.colour, token, from, m.to);
    let i = 0;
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
      if (m.captures.length) { playBust(); buzz([40, 40, 80]); }
      else if (m.to === HOME) playBank(40);
    }, HOP_MS);
  }, [state, busy]);

  const current = state?.players[state.current];
  const moves = useMemo(() => (state && state.phase === 'move' ? legalMoves(state) : []), [state]);
  const movable = useMemo(() => new Set(moves.map(m => m.token)), [moves]);
  const humanTurn = !!current && !current.isBot && state?.phase !== 'over';

  // Bots roll and move by themselves; a human with only one possible move gets it made for them.
  useEffect(() => {
    if (!state || state.phase === 'over' || busy || !current) return;
    if (current.isBot) {
      const t = window.setTimeout(() => {
        if (state.phase === 'roll') doRoll();
        else {
          const tok = botMove(state);
          if (tok !== null) doMove(tok);
        }
      }, BOT_MS);
      return () => clearTimeout(t);
    }
    if (state.phase === 'move' && moves.length === 1) {
      const t = window.setTimeout(() => doMove(moves[0].token), 450);
      return () => clearTimeout(t);
    }
  }, [state, busy, current, moves, doRoll, doMove]);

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
    <header className="w-full max-w-5xl mx-auto px-4 sm:px-6 pt-4 flex items-center justify-between gap-3">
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
    <div className="min-h-screen bg-gradient-to-br from-violet-950 via-indigo-950 to-slate-950 text-white flex flex-col">
      <style>{`@keyframes ludo-shake { 0% { transform: rotate(-8deg) } 50% { transform: rotate(8deg) translateY(-3px) } 100% { transform: rotate(-8deg) } }`}</style>
      {header}
      <main className="flex-1 w-full max-w-5xl mx-auto px-3 sm:px-6 py-4 flex items-center justify-center">{children}</main>
      {footer && <LegalLinks rules="/ludo-rules/" />}
    </div>
  );

  if (screen === 'home' || !state || !current) {
    const choice = (on: boolean) => `flex-1 py-2.5 rounded-xl font-bold text-sm border-2 transition-colors ${on ? 'bg-amber-400 text-slate-950 border-amber-300' : 'bg-white/5 border-white/15 text-violet-100 hover:bg-white/10'}`;
    return shell(
      <div className="w-full grid lg:grid-cols-2 gap-8 lg:gap-12 items-center">
        <div className="text-center lg:text-left">
          <div className="flex gap-2 justify-center lg:justify-start mb-3" aria-hidden="true">
            {(['red', 'green', 'yellow', 'blue'] as const).map(c => (
              <span key={c} className="w-9 h-9 rounded-full border-4 border-white shadow-lg" style={{ background: COLOUR_HEX[c] }} />
            ))}
          </div>
          <h1 className="font-display text-5xl sm:text-6xl lg:text-7xl font-black text-amber-300 leading-none mb-3">Street Ludo</h1>
          <p className="text-lg sm:text-xl text-violet-100 font-semibold mb-4">Roll a 6 to get out. Race all four tokens home.<br className="hidden sm:block" /> Land on a rival and send them back to the start.</p>
          {stats.played > 0 && (
            <p className="text-sm text-violet-200/80 font-semibold">You've won {stats.wins} of {stats.played} game{stats.played === 1 ? '' : 's'} against the bots.</p>
          )}
        </div>
        <div className="bg-white/[0.07] border border-white/15 rounded-3xl p-5 sm:p-6 shadow-2xl w-full max-w-md mx-auto">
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
            <Toggle label="Safe squares" detail="Nobody can be captured on a start square or a ★ star." on={rules.safeSquares} onChange={v => setRules({ ...rules, safeSquares: v })} />
            <Toggle label="Bonus rolls" detail="Capturing, or getting a token home, earns another roll." on={rules.bonusRolls} onChange={v => setRules({ ...rules, bonusRolls: v })} />
            <Toggle label="Blockades" detail="Two of your tokens on one square can't be captured or passed." on={rules.blockades} onChange={v => setRules({ ...rules, blockades: v })} />
          </details>
          <button onClick={start} className="w-full bg-emerald-500 hover:bg-emerald-400 text-white font-display font-black text-xl py-4 rounded-2xl border-b-4 border-emerald-700 shadow-xl active:translate-y-1 active:border-b-0">
            PLAY ▶
          </button>
        </div>
      </div>
    );
  }

  const colour = COLOUR_HEX[current.colour];
  const showFace = rolling ? rollFace : state.dice;
  const prompt = state.phase === 'over'
    ? ''
    : current.isBot
      ? `${current.name} is ${state.phase === 'roll' ? 'rolling' : 'thinking'}…`
      : state.phase === 'roll'
        ? (mode === 'local' ? `${current.name}: tap ROLL` : 'Your go: tap ROLL')
        : moves.length > 1 ? 'Tap a glowing token to move it' : 'Moving…';

  const winner = state.winner !== null ? state.players[state.winner] : null;

  return shell(
    <div className="w-full flex flex-col lg:flex-row items-center lg:items-start justify-center gap-4 lg:gap-8">
      <div className="relative w-full max-w-[min(92vw,640px)] lg:max-w-[600px] aspect-square">
        <LudoBoard state={state} movable={humanTurn ? movable : new Set()} moving={moving} onToken={doMove} safeSquares={state.rules.safeSquares} />
        {winner && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/55 rounded-2xl">
            <div className="bg-slate-900/95 border-4 rounded-3xl p-6 text-center max-w-xs mx-4 shadow-2xl" style={{ borderColor: COLOUR_HEX[winner.colour] }}>
              <div className="text-5xl mb-2" aria-hidden="true">{mode === 'bots' && state.winner !== 0 ? '😤' : '🏆'}</div>
              <h2 className="font-display text-3xl font-black text-amber-300 mb-1">{state.message}</h2>
              <p className="text-sm text-violet-200 mb-5">{mode === 'bots' && state.winner !== 0 ? 'So close. Run it back?' : 'All four tokens home.'}</p>
              <div className="flex flex-col gap-2">
                <button onClick={start} className="bg-emerald-500 hover:bg-emerald-400 font-black py-3 rounded-xl border-b-4 border-emerald-700">Play again ↺</button>
                <button onClick={() => { playClick(); setScreen('home'); }} className="bg-white/10 hover:bg-white/20 font-bold py-2.5 rounded-xl">Change setup</button>
              </div>
            </div>
          </div>
        )}
      </div>

      <aside className="w-full max-w-[min(92vw,640px)] lg:w-72 flex lg:flex-col gap-3 items-stretch">
        <div className="flex-1 lg:flex-none rounded-2xl bg-white/[0.07] border border-white/15 p-3 sm:p-4 flex items-center lg:flex-col gap-3 lg:gap-4">
          <Die value={showFace} rolling={rolling} colour={colour} />
          <div className="flex-1 min-w-0 lg:text-center">
            <p className="text-sm font-bold text-white/90 min-h-[2.5rem]" aria-live="polite">{state.message}</p>
            <p className="text-xs text-violet-200/80 font-semibold">{prompt}</p>
          </div>
          {humanTurn && state.phase === 'roll' && (
            <button
              onClick={doRoll}
              disabled={busy}
              className="shrink-0 font-display font-black text-lg px-5 py-3 rounded-xl border-b-4 text-white shadow-lg active:translate-y-0.5 disabled:opacity-60"
              style={{ background: colour, borderColor: 'rgba(0,0,0,0.35)' }}
            >
              ROLL
            </button>
          )}
        </div>
        <ol className="hidden sm:grid grid-cols-2 lg:grid-cols-1 gap-2 lg:w-full" aria-label="Players">
          {state.players.map((p, i) => {
            const home = p.tokens.filter(t => t === HOME).length;
            const out = p.tokens.filter(t => t !== YARD && t !== HOME).length;
            return (
              <li key={p.colour} className={`rounded-xl px-3 py-2 flex items-center gap-2 border ${i === state.current && state.phase !== 'over' ? 'bg-white/15 border-amber-300' : 'bg-white/[0.05] border-white/10'}`}>
                <span className="w-4 h-4 rounded-full border-2 border-white shrink-0" style={{ background: COLOUR_HEX[p.colour] }} />
                <span className="font-bold text-sm truncate flex-1">{p.name}</span>
                <span className="text-xs text-violet-200 tabular-nums">🏠 {home} · out {out}</span>
              </li>
            );
          })}
        </ol>
      </aside>
    </div>,
    false,
  );
};

export default LudoApp;
