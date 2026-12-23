// ayo-app/AyoApp.tsx - Full-featured, accessible Ayò Ọlọ́pọ́n v2 (AI, Online 1v1, Pass & Play, Challenges, 3D View, Seed Skins, Pictorial Guide)
import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  AyoState, AyoDifficulty, AyoRuleSet, AyoChallenge,
  AI_OPPONENTS, SEED_SKINS, AYO_CHALLENGES,
  createAyoGame, applyAyoMove, getLegalMoves, chooseAyoAIMove, createAyoDailyPuzzle,
} from './engine';
import {
  playSeedClack, playSeedScoop, playCaptureSound, playAyoClick, playAyoWinSound,
  playAyoGoodGameSound, playYourTurn, setAyoMuted, isAyoMuted,
} from './sounds';
import {
  createAyoOnlineRoom, getAyoInviteUrl, useAyoOnlineRoom,
} from './online';
import { loadNickname, saveNickname } from '../core/online';
import { track, trackOpen } from '../core/analytics';
import { recordDailyWin, getDailyStatus, utcDay, dailyNumber, shareOrCopy, streakLabel } from '../core/daily';
import DailyStreakBadge from '../components/DailyStreakBadge';
import StreakReminder from '../components/StreakReminder';
import { syncReminders } from '../core/pwa';
import AyoTutorial, { hasSeenTutorial } from './AyoTutorial';
import { flySeedsToScore } from './effects';
import LegalLinks from '../components/LegalLinks';

interface AyoProfile {
  xp: number;
  wins: number;
  games: number;
  skinId: string;
}

const PROFILE_KEY = 'ayo-olopon-profile-v2';

const loadProfile = (): AyoProfile => {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (raw) return { xp: 0, wins: 0, games: 0, skinId: 'classic', ...JSON.parse(raw) };
  } catch {}
  return { xp: 0, wins: 0, games: 0, skinId: 'classic' };
};

const saveProfile = (p: AyoProfile) => {
  try { localStorage.setItem(PROFILE_KEY, JSON.stringify(p)); } catch {}
};

const getLevel = (xp: number) => Math.floor(xp / 100) + 1;

const REACTIONS = ['👏', '🔥', '😱', '😂', '👑', 'E kú iṣẹ́!'];

// Sowing speed. Brisk unless the player has picked another: a long relay at Classic takes about 20 seconds.
type SowPace = 'slow' | 'steady' | 'brisk';
const PACE_KEY = 'ayo-sow-pace-v1';
const loadSowPace = (): SowPace => {
  try {
    const saved = localStorage.getItem(PACE_KEY);
    if (saved === 'slow' || saved === 'steady' || saved === 'brisk') return saved;
  } catch { /* storage unavailable */ }
  return 'brisk';
};

const AyoApp: React.FC = () => {
  const [screen, setScreen] = useState<'lobby' | 'game' | 'online'>('lobby');
  const [modeTab, setModeTab] = useState<'ai' | 'online' | 'local' | 'challenge'>('ai');
  const [selectedOppIdx, setSelectedOppIdx] = useState<number>(0);
  // Daily Ayò: same opening position for everyone each UTC day; winning it extends your streak.
  const todayKey = utcDay();
  const dailyPuzzle = useMemo(() => createAyoDailyPuzzle(todayKey, dailyNumber(todayKey)), [todayKey]);
  const [dailyStreakVersion, setDailyStreakVersion] = useState<number>(0);
  const [dailyResult, setDailyResult] = useState<{ streak: number; firstWinToday: boolean } | null>(null);
  const [ruleSet, setRuleSet] = useState<AyoRuleSet>('yoruba_ayo');
  const [sowPace, setSowPace] = useState<SowPace>(loadSowPace);
  useEffect(() => {
    try { localStorage.setItem(PACE_KEY, sowPace); } catch { /* storage unavailable */ }
  }, [sowPace]);
  const [handGlideMs, setHandGlideMs] = useState<number>(180);
  const [is3D, setIs3D] = useState<boolean>(true);
  const [viewportW, setViewportW] = useState<number>(() => (typeof window === 'undefined' ? 1024 : window.innerWidth));
  useEffect(() => {
    const onResize = () => setViewportW(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  const [muted, setMuted] = useState<boolean>(() => isAyoMuted());
  const [profile, setProfile] = useState<AyoProfile>(() => loadProfile());
  const [showGuide, setShowGuide] = useState<boolean>(false);
  // First visit: open the hands-on tutorial once (not for invite links or players who already have games on record).
  const [showTutorial, setShowTutorial] = useState<boolean>(() => {
    try {
      if (new URLSearchParams(window.location.search).get('room')) return false;
    } catch { /* ignore */ }
    return !hasSeenTutorial() && loadProfile().games === 0;
  });
  const [showSkins, setShowSkins] = useState<boolean>(false);

  // Solo / Local / Challenge game state
  const [gameState, setGameState] = useState<AyoState | null>(null);
  const [moveHint, setMoveHint] = useState<{ pit: number; reason: string } | null>(null);
  const [displayPits, setDisplayPits] = useState<number[]>(Array(12).fill(4));
  const [displayScores, setDisplayScores] = useState<[number, number]>([0, 0]);
  const [animatingPit, setAnimatingPit] = useState<number | null>(null);
  const [animStepKind, setAnimStepKind] = useState<'drop' | 'scoop' | 'capture' | null>(null);
  const [handPit, setHandPit] = useState<number | null>(null);
  const [handPhase, setHandPhase] = useState<'idle' | 'scoop' | 'glide' | 'drop' | 'capture'>('idle');
  const [droppingSeedKey, setDroppingSeedKey] = useState<number>(0);
  // Bumped on every animation step; remounts the little impact rings so each step plays its own.
  const [stepTick, setStepTick] = useState<number>(0);
  const [relayN, setRelayN] = useState<number>(0);
  const [animLong, setAnimLong] = useState<boolean>(false);
  const finishMoveRef = useRef<(() => void) | null>(null);
  const [seedsInHand, setSeedsInHand] = useState<number>(0);
  const [capturedPits, setCapturedPits] = useState<number[]>([]);
  const [isAnimating, setIsAnimating] = useState<boolean>(false);
  const [captureFlash, setCaptureFlash] = useState<string | null>(null);
  const [activeChallenge, setActiveChallenge] = useState<AyoChallenge | null>(null);
  const [isPassAndPlay, setIsPassAndPlay] = useState<boolean>(false);
  const [lastXpEarned, setLastXpEarned] = useState<number>(0);
  const [shareCopied, setShareCopied] = useState<boolean>(false);

  // Online 1v1 state
  const [nickname, setNickname] = useState<string>(() => loadNickname());
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [joinInput, setJoinInput] = useState<string>('');
  const [onlineBusy, setOnlineBusy] = useState<boolean>(false);
  const [onlineErr, setOnlineErr] = useState<string | null>(null);
  const [inviteCopied, setInviteCopied] = useState<boolean>(false);

  const online = useAyoOnlineRoom(roomCode, nickname);
  const animTimersRef = useRef<number[]>([]);

  const level = getLevel(profile.xp);
  const xpInLevel = profile.xp % 100;
  const currentSkin = SEED_SKINS.find((s) => s.id === profile.skinId) || SEED_SKINS[0];
  const opponent = AI_OPPONENTS[selectedOppIdx];

  // Deep-link ?room=XXXX check
  useEffect(() => {
    trackOpen('ayo');
    void syncReminders();
    const params = new URLSearchParams(window.location.search);
    const code = params.get('room')?.trim().toUpperCase();
    if (code && /^[A-Z0-9]{4,6}$/.test(code)) {
      setJoinInput(code);
      setRoomCode(code);
      setScreen('online');
    }
  }, []);

  const clearAnimTimers = () => {
    animTimersRef.current.forEach((id) => clearTimeout(id));
    animTimersRef.current = [];
  };

  useEffect(() => () => clearAnimTimers(), []);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    setAyoMuted(next);
  };

  const awardXp = (won: boolean) => {
    const earned = won ? 45 : 15; // Always reward effort — zero-shame progression!
    setLastXpEarned(earned);
    setProfile((prev) => {
      const updated: AyoProfile = {
        ...prev,
        xp: prev.xp + earned,
        wins: prev.wins + (won ? 1 : 0),
        games: prev.games + 1,
      };
      saveProfile(updated);
      return updated;
    });
  };

  const startLocalGame = (passPlay: boolean, challenge?: AyoChallenge) => {
    playAyoClick();
    clearAnimTimers();
    setIsAnimating(false);
    setMoveHint(null);
    setAnimatingPit(null);
    setHandPit(null);
    setHandPhase('idle');
    setSeedsInHand(0);
    setCapturedPits([]);
    setCaptureFlash(null);
    setLastXpEarned(0);
    setIsPassAndPlay(passPlay);
    setActiveChallenge(challenge || null);

    const rules: AyoRuleSet = challenge ? (challenge.ruleSet ?? 'oware') : ruleSet;
    setDailyResult(null);
    if (challenge?.daily) setSelectedOppIdx(1); // the daily is played against Fadeyi
    const init = createAyoGame(rules, challenge?.pits, challenge?.scores);
    if (challenge) {
      init.lastAction = `🧩 ${challenge.title}: ${challenge.goal}`;
    } else if (passPlay) {
      init.lastAction = 'Ìsàlẹ̀ (South) goes first! Tap a pit on the bottom row.';
    } else {
      init.lastAction = `Your turn against ${opponent.name}! Tap any pit on your row.`;
    }
    setGameState(init);
    setDisplayPits([...init.pits]);
    setDisplayScores([init.scores[0], init.scores[1]]);
    setScreen('game');
    track(challenge?.daily ? 'daily_start' : 'game_start', 'ayo',
      challenge?.daily ? 'daily' : passPlay ? 'pass-play' : challenge ? 'puzzle' : rules);
  };

  const executeMove = (state: AyoState, pit: number) => {
    const names: [string, string] = isPassAndPlay
      ? ['Ìsàlẹ̀ (South)', 'Òkè (North)']
      : ['You', opponent.name];

    const { nextState, steps, captured } = applyAyoMove(state, pit, names);
    if (steps.length === 0) return;

    setMoveHint(null);
    setIsAnimating(true);
    clearAnimTimers();

    // Deliberate, calm wooden-board sowing rhythm with visible hand gliding & dropping 1 seed at a time.
    // Long relay chains speed up as they go, so a 40-seed chain doesn't make you wait half a minute.
    const baseDelay = sowPace === 'slow' ? 920 : sowPace === 'brisk' ? 380 : 680;
    const initialScoopMs = sowPace === 'slow' ? 620 : sowPace === 'brisk' ? 260 : 460;
    const relayPauseMs = sowPace === 'brisk' ? 200 : 380;
    const pacedGlideMs = sowPace === 'slow' ? 430 : sowPace === 'brisk' ? 180 : 320;
    const dropTotal = steps.filter((st) => st.kind === 'drop').length;
    const lastDropIdx = steps.reduce((acc, st, i) => (st.kind === 'drop' ? i : acc), -1);
    const calmSpeedAt = (dropNo: number) => Math.max(0.42, 1 - Math.max(0, dropNo - 7) * 0.022);
    // Traditional relays can run past 100 seeds. The first few always play at the chosen pace; if the whole
    // move would then outlast the limit, the rest is squeezed to fit (but never faster than the eye can follow).
    const CALM_DROPS = 8;
    const maxMoveMs = sowPace === 'slow' ? 20000 : sowPace === 'brisk' ? 7000 : 12000;
    let calmMs = initialScoopMs;
    let restMs = 0;
    let seen = 0;
    steps.forEach((st) => {
      if (st.kind === 'capture') { calmMs += baseDelay * 0.8 + 700; return; }
      const ms = baseDelay * calmSpeedAt(seen) + (st.kind === 'scoop' ? relayPauseMs : 0);
      if (seen < CALM_DROPS) calmMs += ms; else restMs += ms;
      if (st.kind === 'drop') seen++;
    });
    const squeeze = restMs > 0 ? Math.min(1, Math.max(0.2, (maxMoveMs - calmMs) / restMs)) : 1;
    const squeezeAt = (dropNo: number) => (dropNo < CALM_DROPS ? 1 : squeeze);
    const speedAt = (dropNo: number) => calmSpeedAt(dropNo) * squeezeAt(dropNo);
    const human = (seat: number | undefined) => isPassAndPlay || seat === 0;

    setAnimLong(dropTotal > 9);
    setRelayN(0);

    // Step 0: Hand scoops all seeds out of the starting pit
    const initialPicked = state.pits[pit];
    const pickedPits = [...state.pits];
    pickedPits[pit] = 0;
    setHandPit(pit);
    setHandPhase('scoop');
    setAnimatingPit(pit);
    setAnimStepKind('scoop');
    setStepTick((k) => k + 1);
    setDisplayPits(pickedPits);
    setSeedsInHand(initialPicked);
    setCapturedPits([]);
    playSeedScoop(initialPicked, false);

    let elapsed = initialScoopMs;
    let dropNo = 0;
    let relays = 0;
    let finished = false;

    steps.forEach((step, i) => {
      if (step.kind === 'drop') {
        const speed = speedAt(dropNo);
        const stepMs = baseDelay * speed;
        const glideMs = Math.round(stepMs * 0.48);
        dropNo++;
        // Sub-phase A: Hand glides smoothly to the next pit
        const glideTid = window.setTimeout(() => {
          setHandPit(step.activePit);
          setHandPhase('glide');
          setHandGlideMs(Math.min(pacedGlideMs, Math.round(stepMs)));
          setCapturedPits([]);
        }, elapsed);
        animTimersRef.current.push(glideTid);

        // Sub-phase B: Hand drops 1 physical seed downward into the pit
        const dropTid = window.setTimeout(() => {
          setHandPit(step.activePit);
          setHandPhase('drop');
          setDroppingSeedKey((k) => k + 1);
          setStepTick((k) => k + 1);
          setDisplayPits(step.pits);
          setDisplayScores(step.scores);
          setAnimatingPit(step.activePit);
          setAnimStepKind('drop');
          setSeedsInHand(step.seedsInHand);
          playSeedClack(i, step.pits[step.activePit], step.activePit, i === lastDropIdx);
        }, elapsed + glideMs);
        animTimersRef.current.push(dropTid);

        elapsed += stepMs;
      } else if (step.kind === 'scoop') {
        // Relay scoop: hand dips into the non-empty pit and lifts all its seeds
        relays++;
        const relayNo = relays;
        const scoopTid = window.setTimeout(() => {
          setHandPit(step.activePit);
          setHandPhase('scoop');
          setDisplayPits(step.pits);
          setDisplayScores(step.scores);
          setAnimatingPit(step.activePit);
          setAnimStepKind('scoop');
          setStepTick((k) => k + 1);
          setRelayN(relayNo);
          setSeedsInHand(step.seedsInHand);
          setCapturedPits([]);
          playSeedScoop(step.seedsInHand, true);
        }, elapsed);
        animTimersRef.current.push(scoopTid);

        elapsed += baseDelay * speedAt(dropNo) + relayPauseMs * squeezeAt(dropNo);
      } else {
        // Capture highlight + talking-drum audio (traditional opposite-pit, 4-seed, or Oware 2-3)
        const capTid = window.setTimeout(() => {
          setHandPit(step.activePit);
          setHandPhase('capture');
          setDisplayPits(step.pits);
          setAnimatingPit(step.activePit);
          setAnimStepKind('capture');
          setStepTick((k) => k + 1);
          setSeedsInHand(step.seedsInHand);
          if (step.capturedPits && step.capturedPits.length > 0) {
            setCapturedPits(step.capturedPits);
            const taker = step.capturedBy;
            playCaptureSound(step.capturedCount || 4, human(taker));
            flySeedsToScore(step.capturedPits, step.capturedCount || 4, taker ?? 0, currentSkin);
            // The score ticks up as the seeds land, not before.
            const scoreTid = window.setTimeout(() => setDisplayScores(step.scores), 560);
            animTimersRef.current.push(scoreTid);
            const capLabel = step.capturedBy !== undefined
              ? `${names[step.capturedBy]} +${step.capturedCount}`
              : `+${step.capturedCount} Captured`;
            setCaptureFlash(capLabel);
            const flashTid = window.setTimeout(() => setCaptureFlash(null), 1300);
            animTimersRef.current.push(flashTid);
          } else {
            setDisplayScores(step.scores);
          }
        }, elapsed);
        animTimersRef.current.push(capTid);

        elapsed += baseDelay * 0.8 + 700;
      }
    });

    const finish = () => {
      if (finished) return;
      finished = true;
      finishMoveRef.current = null;
      setGameState(nextState);
      setDisplayPits([...nextState.pits]);
      setDisplayScores([nextState.scores[0], nextState.scores[1]]);
      setAnimatingPit(null);
      setAnimStepKind(null);
      setHandPit(null);
      setHandPhase('idle');
      setSeedsInHand(0);
      setCapturedPits([]);
      setAnimLong(false);
      setRelayN(0);
      setIsAnimating(false);

      if (nextState.winner !== null) {
        const humanWon = isPassAndPlay ? true : nextState.winner === 0;
        if (humanWon) playAyoWinSound();
        else playAyoGoodGameSound();
        if (!isPassAndPlay) awardXp(nextState.winner === 0);
        track('game_end', 'ayo', `${activeChallenge?.daily ? 'daily' : isPassAndPlay ? 'pass-play' : 'normal'}-${nextState.winner === 0 ? 'win' : nextState.winner === 'draw' ? 'draw' : 'loss'}`);
        if (activeChallenge?.daily && activeChallenge.day && nextState.winner === 0) {
          track('daily_win', 'ayo');
          const res = recordDailyWin('ayo', activeChallenge.day);
          void syncReminders();
          setDailyResult({ streak: res.streak, firstWinToday: res.firstWinToday });
          setDailyStreakVersion((v) => v + 1);
        }
      } else {
        if (captured >= 4) {
          setCaptureFlash(`Master Capture +${captured}`);
          window.setTimeout(() => setCaptureFlash(null), 1300);
        }
        // Tell the player the board is theirs again.
        if (!isPassAndPlay && nextState.turn === 0) window.setTimeout(playYourTurn, 120);
      }
    };
    finishMoveRef.current = finish;
    const endTid = window.setTimeout(finish, elapsed + 380);
    animTimersRef.current.push(endTid);
  };

  /** Jump straight to the end of the move being animated (for very long relay chains). */
  const skipAnimation = () => {
    const fin = finishMoveRef.current;
    if (!fin) return;
    clearAnimTimers();
    fin();
  };

  // AI Turn trigger (calm pause before AI begins sowing)
  useEffect(() => {
    if (screen !== 'game' || !gameState || isAnimating || isPassAndPlay) return;
    if (gameState.winner !== null || gameState.turn !== 1) return;

    const diff: AyoDifficulty = activeChallenge ? activeChallenge.difficulty : opponent.difficulty;
    const tid = window.setTimeout(() => {
      const move = chooseAyoAIMove(gameState, diff);
      if (move !== null) {
        executeMove(gameState, move);
      }
    }, 1250);
    return () => clearTimeout(tid);
  }, [screen, gameState, isAnimating, isPassAndPlay, opponent, activeChallenge]);

  // Online helpers
  const openOnlineRoom = (code: string) => {
    const clean = code.trim().toUpperCase();
    if (!/^[A-Z0-9]{4,6}$/.test(clean)) {
      setOnlineErr('Enter a valid 4-letter room code.');
      return;
    }
    saveNickname(nickname || 'Player');
    setOnlineErr(null);
    setRoomCode(clean);
    setScreen('online');
    const u = new URL(window.location.href);
    u.searchParams.set('room', clean);
    window.history.replaceState(null, '', u.toString());
  };

  const handleCreateRoom = async () => {
    playAyoClick();
    setOnlineBusy(true);
    setOnlineErr(null);
    try {
      const code = await createAyoOnlineRoom();
      openOnlineRoom(code);
    } catch (e) {
      setOnlineErr(e instanceof Error ? e.message : 'Could not create room.');
    } finally {
      setOnlineBusy(false);
    }
  };

  const leaveOnline = () => {
    playAyoClick();
    setRoomCode(null);
    setScreen('lobby');
    const u = new URL(window.location.href);
    u.searchParams.delete('room');
    window.history.replaceState(null, '', u.toString());
  };

  // On phones the board stands upright, so its height decides whether the whole game fits on one screen.
  const isPhone = viewportW < 640;
  // Everything on the screen that isn't a pit: buttons, messages, name rows, gaps (and reactions online).
  const boardChromePx = screen === 'online' ? 400 : 354;

  // Render seeds inside a pit (visual cluster + crisp accessible count badge)
  const renderSeeds = (count: number) => {
    const visible = Math.min(count, 12);
    return (
      <div className="relative w-full h-full flex flex-wrap items-center justify-center content-center gap-[2%] sm:gap-1 p-1 sm:p-1.5 pointer-events-none">
        {Array.from({ length: visible }, (_, i) => (
          <span
            key={i}
            className={`${isPhone ? 'w-[20%] aspect-square' : 'w-4 h-4'} rounded-full shadow-md inline-block transition-transform duration-200`}
            style={{
              background: currentSkin.gradient,
              border: `1.5px solid ${currentSkin.border}`,
              transform: `translate(${((i % 3) - 1) * 1.5}px, ${((i % 2) - 0.5) * 1.5}px)`,
            }}
          />
        ))}
      </div>
    );
  };

  // Render carved hardwood Ayò board (shared between Solo, Pass & Play, and Online 1v1!)
  const renderBoard = (
    pits: number[],
    scores: [number, number],
    legalMoves: number[],
    canInteract: boolean,
    onPitClick: (pit: number) => void,
    flipPerspective: boolean,
    topLabel: string,
    bottomLabel: string,
    topActive: boolean,
    bottomActive: boolean,
    suggestedPit?: number
  ) => {
    // Bottom row is always the viewer's side; Top row is opponent's side (reversed so counter-clockwise flows naturally!)
    const bottomIndices = flipPerspective ? [6, 7, 8, 9, 10, 11] : [0, 1, 2, 3, 4, 5];
    const topIndices = flipPerspective ? [5, 4, 3, 2, 1, 0] : [11, 10, 9, 8, 7, 6];
    const isVertical = isPhone;
    const topScore = flipPerspective ? scores[0] : scores[1];
    const bottomScore = flipPerspective ? scores[1] : scores[0];

    return (
      <div className="w-full max-w-4xl mx-auto" style={{ perspective: is3D && !isVertical ? '1100px' : undefined }}>
        {/* Top Row Header */}
        <div className="flex items-center justify-between gap-2 mb-2 sm:mb-2.5 px-1 sm:px-2">
          <div className={`inline-flex min-w-0 items-center gap-2 px-3 sm:px-4 py-1.5 rounded-full text-xs sm:text-sm font-bold border-2 transition-all ${
            topActive ? 'bg-amber-400 text-slate-950 border-yellow-200 scale-105 shadow-lg' : 'bg-black/45 text-emerald-100 border-white/15'
          }`}>
            <span className="truncate">{topLabel}</span>
            {topActive && <span className="animate-pulse">⏳</span>}
          </div>
          <div
            key={`top-score-${topScore}`}
            data-score={flipPerspective ? 0 : 1}
            className={`shrink-0 whitespace-nowrap bg-black/50 border border-amber-400/40 px-3 sm:px-4 py-1.5 rounded-full font-display font-black text-amber-300 text-sm sm:text-base tabular-nums ${isAnimating ? 'ayo-pop' : ''}`}
          >
            Captured: {topScore} / 25
          </div>
        </div>

        {/* Carved Hardwood Ọpọ́n Board */}
        <div
          className="relative rounded-[2.2rem] px-4 py-3 sm:p-6 shadow-[0_28px_60px_rgba(0,0,0,0.65)] border-4 border-amber-500/80 transition-transform duration-500"
          style={{
            background: 'linear-gradient(155deg, #7c3a14 0%, #59260a 48%, #3e1905 100%)',
            transform: is3D && !isVertical ? 'rotateX(14deg)' : 'none',
            transformStyle: 'preserve-3d',
          }}
        >
          {/* Decorative wood grain sheen */}
          <div className="absolute inset-0 rounded-[2rem] opacity-20 pointer-events-none" style={{ backgroundImage: 'repeating-linear-gradient(90deg, rgba(255,255,255,0.08) 0px, rgba(255,255,255,0.08) 2px, transparent 2px, transparent 18px)' }} />

          {/* Pits Container + Gliding Hand & Single-Seed Drop Overlay */}
          <div className="relative">
            {handPit !== null && (() => {
              const topIdx = topIndices.indexOf(handPit);
              const botIdx = bottomIndices.indexOf(handPit);
              const col = topIdx !== -1 ? topIdx : botIdx;
              if (col === -1) return null;
              const isTopRow = topIdx !== -1;
              // Wide: pits run left to right along the row. Phone: the board is upright, the
              // opponent's column is on the left and runs top to bottom in reverse index order.
              const leftPct = isVertical ? (isTopRow ? 25 : 75) : ((col + 0.5) / 6) * 100;
              const topPct = isVertical ? ((5 - col + 0.5) / 6) * 100 : (isTopRow ? 24 : 76);
              const handTransform =
                handPhase === 'scoop'
                  ? 'translate(-50%, -44%) scale(0.94)'
                  : handPhase === 'drop'
                    ? 'translate(-50%, -68%) rotate(-10deg) scale(1.02)'
                    : 'translate(-50%, -80%) scale(1.05)';
              return (
                <div
                  aria-hidden="true"
                  className="absolute pointer-events-none z-30"
                  style={{
                    left: `${leftPct}%`,
                    top: `${topPct}%`,
                    transition: `left ${handGlideMs}ms cubic-bezier(0.32, 0.08, 0.24, 1), top ${handGlideMs}ms cubic-bezier(0.32, 0.08, 0.24, 1)`,
                  }}
                >
                  {/* Single falling seed dropping from hand into the pit */}
                  {handPhase === 'drop' && (
                    <span
                      key={droppingSeedKey}
                      className="animate-seed-drop absolute left-1/2 top-0 w-4 h-4 sm:w-5 sm:h-5 rounded-full shadow-[0_6px_14px_rgba(0,0,0,0.65)]"
                      style={{
                        background: currentSkin.gradient,
                        border: `2px solid ${currentSkin.border}`,
                      }}
                    />
                  )}

                  {/* Cupped Hand carrying remaining seeds */}
                  <div
                    className="relative flex flex-col items-center transition-transform duration-200"
                    style={{ transform: handTransform }}
                  >
                    {relayN > 0 && (
                      <div
                        key={`relay-${relayN}`}
                        className="ayo-pop absolute -top-5 left-0 right-0 mx-auto w-max bg-emerald-400 text-slate-950 text-[10px] font-black px-2 py-0.5 rounded-full border border-white shadow"
                      >
                        ↻ Relay{relayN > 1 ? ` ×${relayN}` : ''}
                      </div>
                    )}
                    <div className="relative bg-slate-950/90 border-2 border-amber-400 rounded-2xl px-2.5 py-1.5 shadow-[0_14px_28px_rgba(0,0,0,0.75)] flex items-center gap-1.5">
                      <span className="text-xl sm:text-2xl leading-none select-none">
                        {handPhase === 'scoop' ? '✊' : '🫳'}
                      </span>
                      <div className="flex items-center gap-0.5">
                        {Array.from({ length: Math.min(seedsInHand, 4) }, (_, idx) => (
                          <span
                            key={idx}
                            className="w-2.5 h-2.5 rounded-full inline-block shadow"
                            style={{
                              background: currentSkin.gradient,
                              border: `1px solid ${currentSkin.border}`,
                            }}
                          />
                        ))}
                      </div>
                      <span className="font-display font-black text-amber-300 text-xs sm:text-sm tabular-nums pl-0.5">
                        {seedsInHand}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })()}

          {/* Pits: two rows on wide screens; on phones the board turns upright (two columns of six)
              so the pits get big, easy tap targets. Seeds still travel counter-clockwise: up the
              right-hand column (your pits), then down the left-hand column (opponent's pits). */}
          {(() => {
            const renderPit = (pitIdx: number, isTop: boolean) => {
              const count = pits[pitIdx];
              const label = isTop ? topLabel : bottomLabel;
              const isLegal = canInteract && legalMoves.includes(pitIdx);
              const isSuggested = isLegal && suggestedPit === pitIdx;
              const isActive = animatingPit === pitIdx;
              const isCaptured = capturedPits.includes(pitIdx);
              const stateClass = isCaptured
                ? 'bg-emerald-900 border-emerald-300 ring-4 ring-emerald-400 scale-105'
                : isActive
                  ? 'bg-amber-900 border-yellow-300 ring-4 ring-yellow-300 scale-105'
                  : isLegal
                    ? `bg-[#2c1104] ${isTop ? 'border-amber-400' : 'border-yellow-300'} hover:scale-105 hover:ring-4 hover:ring-yellow-300 cursor-pointer shadow-[inset_0_8px_18px_rgba(0,0,0,0.85)]`
                    : `bg-[#2c1104] ${isTop ? 'border-amber-800/70' : 'border-amber-900/60 opacity-75'} cursor-default shadow-[inset_0_8px_18px_rgba(0,0,0,0.85)]`;
              const badgePos = isTop ? '-top-2 -right-1' : '-bottom-2 -right-1';
              const badgeColor = !isTop && isLegal
                ? 'bg-yellow-400 text-slate-950 border-white'
                : 'bg-slate-950 text-amber-200 border-amber-400/60';
              return (
                <button
                  key={pitIdx}
                  type="button"
                  data-pit={pitIdx}
                  disabled={!isLegal}
                  onClick={() => isLegal && onPitClick(pitIdx)}
                  aria-label={`${label} pit ${(pitIdx % 6) + 1}, ${count} seeds${isLegal ? ', playable' : ''}${isSuggested ? ', suggested move' : ''}`}
                  style={isVertical ? { maxWidth: `clamp(44px, calc((100svh - ${boardChromePx}px) / 6), 92px)` } : undefined}
                  className={`relative aspect-square rounded-full flex items-center justify-center transition-all duration-200 border-2 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-yellow-300 ${isVertical ? 'w-full max-w-[92px] mx-auto' : ''} ${stateClass} ${isSuggested ? 'ring-4 ring-emerald-300' : ''}`}
                >
                  {isActive && animStepKind && (
                    <span
                      key={`ring-${stepTick}`}
                      aria-hidden="true"
                      className={`pointer-events-none absolute inset-0 rounded-full ${
                        animStepKind === 'scoop' ? 'ayo-pull' : animStepKind === 'capture' ? 'ayo-burst' : 'ayo-ripple'
                      }`}
                    />
                  )}
                  <span
                    key={`seeds-${isActive && animStepKind === 'drop' ? stepTick : 'idle'}`}
                    className={`absolute inset-0 ${isActive && animStepKind === 'drop' ? 'ayo-thump' : ''}`}
                  >
                    {renderSeeds(count)}
                  </span>
                  <span
                    key={`badge-${count}`}
                    className={`absolute ${badgePos} border font-display font-black text-xs sm:text-sm min-w-[26px] h-[26px] px-1.5 rounded-full flex items-center justify-center shadow tabular-nums ${badgeColor} ${isActive ? 'ayo-pop' : ''}`}
                  >
                    {count}
                  </span>
                </button>
              );
            };

            if (isVertical) {
              const leftCol = [...topIndices].reverse();      // opponent, top to bottom
              const rightCol = [...bottomIndices].reverse();  // you, top to bottom
              return (
                <div className="relative">
                  <div className="absolute left-1/2 top-0 bottom-0 w-1.5 -translate-x-1/2 rounded-full bg-gradient-to-b from-amber-900 via-amber-400/50 to-amber-900 opacity-70" />
                  <div
                    className="grid grid-cols-2 gap-x-6 gap-y-2 relative z-10"
                    style={{ gridAutoFlow: 'column', gridTemplateRows: 'repeat(6, auto)' }}
                  >
                    {leftCol.map((i) => renderPit(i, true))}
                    {rightCol.map((i) => renderPit(i, false))}
                  </div>
                </div>
              );
            }

            return (
              <>
                {/* Top Row (Opponent) */}
                <div className="grid grid-cols-6 gap-2 sm:gap-3.5 mb-3 sm:mb-4 relative z-10">
                  {topIndices.map((i) => renderPit(i, true))}
                </div>

                {/* Center Wood Divider */}
                <div className="h-1.5 rounded-full bg-gradient-to-r from-amber-900 via-amber-400/50 to-amber-900 mb-3 sm:mb-4 opacity-70" />

                {/* Bottom Row (Player) */}
                <div className="grid grid-cols-6 gap-2 sm:gap-3.5 relative z-10">
                  {bottomIndices.map((i) => renderPit(i, false))}
                </div>
              </>
            );
          })()}
          </div>
        </div>

        {/* Bottom Row Header */}
        <div className="flex items-center justify-between gap-2 mt-2 sm:mt-3 px-1 sm:px-2">
          <div className={`inline-flex min-w-0 items-center gap-2 px-3 sm:px-4 py-1.5 rounded-full text-xs sm:text-sm font-bold border-2 transition-all ${
            bottomActive ? 'bg-yellow-400 text-slate-950 border-white scale-105 shadow-lg' : 'bg-black/45 text-emerald-100 border-white/15'
          }`}>
            <span className="truncate">{bottomLabel}</span>
            {bottomActive && <span className="shrink-0">◀<span className="sr-only sm:not-sr-only"> Your Move</span></span>}
          </div>
          <div
            key={`bottom-score-${bottomScore}`}
            data-score={flipPerspective ? 1 : 0}
            className={`shrink-0 whitespace-nowrap bg-black/50 border border-emerald-400/50 px-3 sm:px-4 py-1.5 rounded-full font-display font-black text-emerald-300 text-sm sm:text-base tabular-nums ${isAnimating ? 'ayo-pop' : ''}`}
          >
            Captured: {bottomScore} / 25
          </div>
        </div>
      </div>
    );
  };

  // --- PICTORIAL VISUAL GUIDE MODAL ---
  const renderPictorialGuide = () => (
    <div className="fixed inset-0 bg-black/85 flex items-center justify-center z-[100] p-4">
      <div className="bg-gradient-to-br from-emerald-950 via-teal-950 to-slate-950 text-white p-6 rounded-[2rem] max-w-xl w-full relative shadow-2xl border-4 border-amber-400 max-h-[90vh] overflow-y-auto">
        <button
          onClick={() => setShowGuide(false)}
          className="absolute top-4 right-4 text-xl bg-white/10 hover:bg-white/20 px-3 py-1 rounded-full font-bold"
          aria-label="Close guide"
        >
          ✕
        </button>

        <h2 className="font-display text-2xl sm:text-3xl font-black text-amber-300 text-center mb-4">
          🐚 How to Play Ayò Ọlọ́pọ́n
        </h2>

        {/* Mini Visual Board Diagram (changes with the selected rule set) */}
        {ruleSet === 'yoruba_ayo' && (
          <div className="bg-[#4b2009] border-2 border-amber-400 rounded-2xl p-3.5 mb-4 text-center">
            <div className="text-[11px] font-bold text-amber-200 mb-1.5">⬅️ Counter-Clockwise Relay Sowing (Traditional Ayò)</div>
            <div className="grid grid-cols-6 gap-1.5 mb-2">
              {[4, 4, 5, 4, 4, 4].map((n, i) => (
                <div key={i} className={`py-2 rounded-full font-display font-black text-sm border ${i === 2 ? 'bg-emerald-700 border-emerald-300 text-white' : 'bg-[#2a1003] border-amber-700 text-amber-200'}`}>
                  {i === 2 ? '5 ✔' : n}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-6 gap-1.5">
              {[4, 4, 1, 4, 0, 4].map((n, i) => (
                <div key={i} className={`py-2 rounded-full font-display font-black text-sm border ${i === 2 ? 'bg-amber-400 text-slate-950 border-white' : 'bg-[#2a1003] border-amber-700 text-amber-200'}`}>
                  {i === 2 ? '1 🫳' : n}
                </div>
              ))}
            </div>
            <div className="text-[11px] font-bold text-emerald-200 mt-1.5">
              Last seed lands in an EMPTY pit on your own row? Capture every seed in the pit opposite it!
            </div>
          </div>
        )}
        {ruleSet === 'street_ayo' && (
          <div className="bg-[#4b2009] border-2 border-amber-400 rounded-2xl p-3.5 mb-4 text-center">
            <div className="text-[11px] font-bold text-amber-200 mb-1.5">⬅️ Counter-Clockwise Relay Sowing (Street Ayò house rules)</div>
            <div className="grid grid-cols-6 gap-1.5 mb-2">
              {[4, 4, 4, 3, 4, 4].map((n, i) => (
                <div key={i} className={`py-2 rounded-full font-display font-black text-sm border ${i === 3 ? 'bg-emerald-700 border-emerald-300 text-white' : 'bg-[#2a1003] border-amber-700 text-amber-200'}`}>
                  {i === 3 ? '3+1=4!' : n}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-6 gap-1.5">
              {[4, 4, 4, 4, 0, 4].map((n, i) => (
                <div key={i} className={`py-2 rounded-full font-display font-black text-sm border ${i === 4 ? 'bg-amber-400 text-slate-950 border-white' : 'bg-[#2a1003] border-amber-700 text-amber-200'}`}>
                  {i === 4 ? '✋' : n}
                </div>
              ))}
            </div>
            <div className="text-[11px] font-bold text-emerald-200 mt-1.5">
              Any pit reaching 4 seeds is CAPTURED! Land on a non-empty pit? Scoop &amp; keep sowing! ➡️
            </div>
          </div>
        )}

        <ul className="space-y-2.5 text-sm text-emerald-50 mb-5">
          <li><strong>🌱 Counter-Clockwise Sowing:</strong> Pick up all seeds from any pit on your row and drop them one by one counter-clockwise{ruleSet === 'oware' ? '' : ', skipping the pit you picked them from'}.</li>
          {ruleSet === 'yoruba_ayo' && (
            <>
              <li><strong>🔄 Relay Sowing:</strong> If your last seed lands in a pit that already has seeds (on either side), <strong>scoop up all seeds</strong> in that pit and keep sowing. Your turn ends when your last seed lands in an empty pit.</li>
              <li><strong>🔥 Capture:</strong> If that final seed lands in an empty pit on <strong>your own row</strong> and the pit directly opposite holds seeds, you capture all of them. Landing in an empty pit on your opponent&apos;s row captures nothing.</li>
            </>
          )}
          {ruleSet === 'street_ayo' && (
            <>
              <li><strong>🔄 Relay Sowing:</strong> If your last seed lands in a pit that already has seeds, <strong>scoop up all seeds</strong> in that pit and keep sowing! Your turn ends when your last seed lands in an empty pit (making 1) or completes a 4-seed capture.</li>
              <li><strong>🔥 4-Seed Capture (house rule):</strong> Whenever a pit reaches <strong>4 seeds</strong> during sowing, those 4 seeds are captured immediately (by the pit’s owner mid-sow, or by YOU if it was your final seed!).</li>
            </>
          )}
          {ruleSet === 'oware' && (
            <li><strong>🔥 Oware Capture:</strong> Sow in a single lap. If your last seed makes a pit on your opponent&apos;s row hold <strong>2 or 3</strong> seeds, capture it, plus any unbroken run of 2s and 3s directly behind it.</li>
          )}
          <li><strong>🤝 Golden Rule (Feed Opponent):</strong> If your opponent’s row is empty, you must play a move that drops seeds into their row if possible.</li>
          <li><strong>🏆 Win:</strong> First player to capture <strong>25 or more seeds</strong> out of 48 wins! If a player cannot move, the other player keeps the seeds left on their own row.</li>
        </ul>

        <button
          onClick={() => setShowGuide(false)}
          className="w-full bg-amber-400 hover:bg-amber-300 text-slate-950 font-display font-black py-3 rounded-xl border-b-4 border-amber-600 text-lg"
        >
          Got It — Let&apos;s Play! 🐚
        </button>
      </div>
    </div>
  );

  // --- SEED SKINS MODAL ---
  const renderSkinsModal = () => (
    <div className="fixed inset-0 bg-black/85 flex items-center justify-center z-[100] p-4">
      <div className="bg-gradient-to-br from-emerald-950 via-teal-950 to-slate-950 text-white p-6 rounded-[2rem] max-w-md w-full relative shadow-2xl border-4 border-amber-400 max-h-[90vh] overflow-y-auto">
        <button onClick={() => setShowSkins(false)} className="absolute top-4 right-4 text-xl bg-white/10 px-3 py-1 rounded-full font-bold">✕</button>
        <h2 className="font-display text-2xl font-black text-amber-300 text-center mb-1">🎨 Seed Skins</h2>
        <p className="text-xs text-emerald-200 text-center mb-4">You are Level {level} ({profile.xp} XP) — earn XP every match!</p>
        <div className="grid grid-cols-2 gap-3 mb-5">
          {SEED_SKINS.map((skin) => {
            const unlocked = level >= skin.unlockLevel;
            const active = profile.skinId === skin.id;
            return (
              <button
                key={skin.id}
                disabled={!unlocked}
                onClick={() => {
                  playAyoClick();
                  const next = { ...profile, skinId: skin.id };
                  setProfile(next);
                  saveProfile(next);
                }}
                className={`p-3.5 rounded-2xl border-2 text-center transition-all ${
                  active
                    ? 'border-amber-400 bg-amber-400/20'
                    : unlocked
                      ? 'border-white/20 bg-white/5 hover:bg-white/15'
                      : 'border-white/10 bg-black/30 opacity-50 cursor-not-allowed'
                }`}
              >
                <div
                  className="w-10 h-10 rounded-full mx-auto mb-2 shadow-lg"
                  style={{ background: skin.gradient, border: `2px solid ${skin.border}` }}
                />
                <div className="font-bold text-sm">{skin.emoji} {skin.name}</div>
                <div className="text-[11px] text-emerald-200 mt-0.5">
                  {active ? '✓ Active' : unlocked ? 'Tap to equip' : `🔒 Level ${skin.unlockLevel}`}
                </div>
              </button>
            );
          })}
        </div>
        <button onClick={() => setShowSkins(false)} className="w-full bg-amber-400 text-slate-950 font-display font-black py-2.5 rounded-xl border-b-4 border-amber-600">
          Done
        </button>
      </div>
    </div>
  );

  // =========================================================================
  // 1. ONLINE 1v1 ROOM SCREEN
  // =========================================================================
  if (screen === 'online' && roomCode) {
    const v = online.view;
    const inviteUrl = getAyoInviteUrl(roomCode);
    const isHost = v?.you === 0;
    const mySeat = v?.you ?? 0;

    const handleCopyInvite = async () => {
      playAyoClick();
      try {
        await navigator.clipboard.writeText(inviteUrl);
        setInviteCopied(true);
        setTimeout(() => setInviteCopied(false), 2400);
      } catch {}
    };

    const handleShareInvite = async () => {
      playAyoClick();
      const text = `🐚 Challenge me to Ayò Ọlọ́pọ́n (Yorùbá Mancala) live! Join Room ${roomCode}:\n${inviteUrl}`;
      try {
        if (navigator.share) {
          await navigator.share({ title: `Ayò Ọlọ́pọ́n — Room ${roomCode}`, text, url: inviteUrl });
          return;
        }
      } catch {}
      handleCopyInvite();
    };

    if (!v || v.phase === 'lobby') {
      return (
        <div className="min-h-screen bg-gradient-to-br from-emerald-950 via-green-950 to-slate-950 text-white flex flex-col items-center justify-center p-4">
          <button onClick={leaveOnline} className="fixed top-4 left-4 bg-black/45 hover:bg-black/65 px-4 py-2 rounded-full text-xs sm:text-sm font-bold border border-white/20">
            ← Leave Room
          </button>

          <div className="bg-white/10 backdrop-blur-md p-6 sm:p-8 rounded-[2rem] border-2 border-amber-400/50 shadow-2xl max-w-3xl w-full grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
            <div>
              <div className="inline-flex items-center gap-2 bg-black/40 px-3 py-1 rounded-full text-xs font-bold text-emerald-200 mb-2">
                <span className={`w-2.5 h-2.5 rounded-full ${online.status === 'connected' ? 'bg-emerald-400' : 'bg-yellow-400 animate-pulse'}`} />
                Online 1v1 Ayò Room
              </div>
              <h1 className="font-display text-5xl font-black tracking-widest text-amber-300 tabular-nums mb-1">{roomCode}</h1>
              <p className="text-xs sm:text-sm text-emerald-100 mb-4">Send the invite link on WhatsApp — zero sign-up!</p>

              <div className="flex gap-2 mb-4">
                <button onClick={handleCopyInvite} className="flex-1 bg-emerald-700 hover:bg-emerald-600 text-white font-bold py-2.5 px-3 rounded-xl border-b-4 border-emerald-900 text-sm">
                  {inviteCopied ? '✓ Link Copied!' : '📋 Copy Invite'}
                </button>
                <button onClick={handleShareInvite} className="bg-amber-400 hover:bg-amber-300 text-slate-950 font-black py-2.5 px-4 rounded-xl border-b-4 border-amber-600 text-sm">
                  📤 Share
                </button>
              </div>

              {online.error && (
                <div className="mb-3 bg-red-800/90 border border-red-300 text-white text-xs font-bold px-3 py-2 rounded-xl">
                  ⚠️ {online.error}
                </div>
              )}

              {isHost ? (
                <button
                  disabled={(v?.seats.length ?? 0) < 2}
                  onClick={() => { playAyoClick(); online.sendStart(ruleSet); }}
                  className="w-full bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 font-display font-black py-3.5 rounded-2xl text-lg border-b-4 border-amber-600 transition-all"
                >
                  {(v?.seats.length ?? 0) < 2 ? 'Waiting for Friend to Join...' : 'START 1v1 MATCH ▶'}
                </button>
              ) : (
                <div className="bg-black/35 rounded-xl p-3 text-sm font-bold text-amber-200 text-center animate-pulse">
                  ⏳ Waiting for {v?.seats[0]?.name || 'Host'} to start...
                </div>
              )}
            </div>

            <div className="bg-black/30 rounded-2xl p-4 border border-white/15 space-y-2.5">
              <div className="text-xs font-bold uppercase tracking-wider text-emerald-200">Players ({v?.seats.length ?? 0} / 2)</div>
              {[0, 1].map((idx) => {
                const s = v?.seats[idx];
                return s ? (
                  <div key={idx} className={`flex items-center justify-between px-3.5 py-3 rounded-xl border ${mySeat === idx ? 'bg-amber-400/20 border-amber-400' : 'bg-white/10 border-white/15'}`}>
                    <span className="font-bold text-sm">{idx === 0 ? '👑' : '🐚'} {s.name} {mySeat === idx && '(You)'}</span>
                    <span className="text-xs font-bold text-emerald-300">Ready</span>
                  </div>
                ) : (
                  <div key={idx} className="px-3.5 py-3 rounded-xl border border-dashed border-white/20 text-sm text-emerald-200/70">
                    Waiting for opponent...
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      );
    }

    const g = v.game!;
    const flip = mySeat === 1;
    const isMyTurn = v.phase === 'playing' && g.turn === mySeat;
    const legal = isMyTurn ? getLegalMoves(g) : [];
    const oppIdx = mySeat === 0 ? 1 : 0;
    const oppSeat = v.seats[oppIdx];
    const meSeat = v.seats[mySeat];

    return (
      <div className="min-h-screen supports-[height:100svh]:min-h-[100svh] bg-gradient-to-br from-emerald-950 via-green-950 to-slate-950 text-white flex flex-col justify-between p-4">
        <div className="max-w-5xl w-full mx-auto flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <button onClick={leaveOnline} className="bg-red-700 hover:bg-red-600 px-3.5 py-1.5 rounded-full text-xs font-bold border-b-4 border-red-900">
              LEAVE
            </button>
            <button onClick={handleCopyInvite} className="bg-black/45 px-3.5 py-1.5 rounded-full text-xs font-black text-amber-300 border border-amber-400/40 tabular-nums">
              {inviteCopied ? '✓ Copied' : `🌐 Room ${v.code}`}
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => setIs3D(!is3D)} className="hidden sm:block bg-black/45 px-3 py-1.5 rounded-full text-xs font-bold border border-white/20">
              {is3D ? '🧊 3D On' : '📐 2D View'}
            </button>
            <button onClick={toggleMute} className="bg-black/45 px-3 py-1.5 rounded-full text-sm border border-white/20" aria-label="Toggle sound">
              {muted ? '🔇' : '🔊'}
            </button>
          </div>
        </div>

        <div className="my-auto py-2 sm:py-4">
          <div aria-live="polite" className="text-center mb-3">
            <span className="inline-block bg-black/50 border border-white/20 px-5 py-1.5 rounded-full text-sm font-bold text-amber-100">
              {g.lastAction}
            </span>
          </div>

          {online.reactions.length > 0 && (
            <div className="text-center mb-2">
              <span className="inline-block bg-white text-slate-950 font-display font-black px-4 py-1 rounded-full border-2 border-amber-400 shadow-xl animate-bounce">
                {v.seats[online.reactions[online.reactions.length - 1].seat]?.name}: {online.reactions[online.reactions.length - 1].emoji}
              </span>
            </div>
          )}

          {renderBoard(
            g.pits,
            g.scores,
            legal,
            isMyTurn,
            (pit) => { playSeedClack(0, 1, pit); online.sendMove(pit); },
            flip,
            `${oppSeat?.name || 'Opponent'} (🏆 ${oppSeat?.wins ?? 0})`,
            `${meSeat?.name || 'You'} (🏆 ${meSeat?.wins ?? 0})`,
            v.phase === 'playing' && g.turn === oppIdx,
            isMyTurn
          )}

          {/* Reactions Bar */}
          <div className="flex justify-center mt-3 sm:mt-5">
            <div className="flex items-center gap-1.5 bg-black/45 px-3 py-1.5 rounded-full border border-white/15">
              {REACTIONS.map((emoji) => (
                <button
                  key={emoji}
                  onClick={() => { playAyoClick(); online.sendReact(emoji); }}
                  className="hover:scale-125 transition-transform px-2 py-0.5 text-sm font-black"
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>

          {/* Online End Banner */}
          {v.phase === 'over' && (
            <div className="max-w-md mx-auto mt-5 bg-white/10 backdrop-blur-md border-2 border-amber-400 rounded-3xl p-5 text-center shadow-2xl">
              <div className="text-5xl mb-2">{g.winner === mySeat ? '🏆' : g.winner === 'draw' ? '🤝' : '🙌'}</div>
              <h2 className="font-display text-3xl font-black text-amber-300 mb-1">
                {g.winner === mySeat ? 'YOU WON!' : g.winner === 'draw' ? 'NOBLE DRAW!' : 'GOOD GAME!'}
              </h2>
              <p className="text-sm text-emerald-100 mb-4">{g.lastAction}</p>
              <div className="flex gap-3 justify-center">
                <button onClick={leaveOnline} className="bg-slate-700 hover:bg-slate-600 px-5 py-2.5 rounded-full font-bold text-sm">
                  Leave
                </button>
                {isHost ? (
                  <button onClick={() => online.sendStart(g.ruleSet)} className="bg-amber-400 hover:bg-amber-300 text-slate-950 font-display font-black px-6 py-2.5 rounded-full text-sm border-b-4 border-amber-600">
                    ⚡ Rematch!
                  </button>
                ) : (
                  <span className="text-xs text-amber-200 self-center animate-pulse">Waiting for host rematch...</span>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // 2. SOLO / PASS & PLAY / CHALLENGE GAME SCREEN
  // =========================================================================
  if (screen === 'game' && gameState) {
    const canMove = !isAnimating && gameState.winner === null && (isPassAndPlay || gameState.turn === 0);
    const legal = canMove ? getLegalMoves(gameState) : [];
    const canRequestHint = canMove && legal.length > 0 && !isPassAndPlay && !activeChallenge && profile.games === 0;
    const showMoveHint = () => {
      const pit = chooseAyoAIMove(gameState, 'medium');
      if (pit === null) return;

      const { nextState, steps, captured } = applyAyoMove(gameState, pit);
      let reason: string;
      if (nextState.winner === gameState.turn) {
        reason = 'This move wins the match.';
      } else if (captured > 0) {
        reason = gameState.ruleSet === 'yoruba_ayo' && steps.some((step) => step.kind === 'capture')
          ? `Your last seed lands in an empty pit on your side and captures ${captured} from across the board.`
          : `This move captures ${captured} ${captured === 1 ? 'seed' : 'seeds'}.`;
      } else if (nextState.winner !== null) {
        reason = nextState.winner === 'draw' ? 'This move secures a draw.' : 'This move is your best available option.';
      } else {
        const mostTheyCanCapture = Math.max(0, ...getLegalMoves(nextState).map(
          (reply) => applyAyoMove(nextState, reply).captured
        ));
        reason = mostTheyCanCapture === 0
          ? `${opponent.name} can’t capture any seeds on the next turn.`
          : `${opponent.name} can capture at most ${mostTheyCanCapture} ${mostTheyCanCapture === 1 ? 'seed' : 'seeds'} on the next turn.`;
      }
      setMoveHint({ pit, reason });
    };
    const humanWon = gameState.winner === 0;
    const closeMatch = Math.abs(gameState.scores[0] - gameState.scores[1]) <= 4;

    const handleShareResult = async () => {
      playAyoClick();
      track('share', 'ayo', activeChallenge?.daily ? 'daily' : 'normal');
      if (activeChallenge?.daily && !isPassAndPlay) {
        const num = dailyNumber(activeChallenge.day);
        const humanMoves = Math.ceil(gameState.moveCount / 2);
        const status = getDailyStatus('ayo', activeChallenge.day);
        const dailyText = humanWon
          ? `🐚 Ayò Ọlọ́pọ́n Daily #${num}\n🏆 Beat ${opponent.name} ${gameState.scores[0]}–${gameState.scores[1]} in ${humanMoves} move${humanMoves === 1 ? '' : 's'}${status.streak > 0 ? `\n🔥 ${streakLabel(status.streak)}` : ''}\nSame opening for everyone. Can you do it faster?`
          : `🐚 Ayò Ọlọ́pọ́n Daily #${num}\n${opponent.name} won ${gameState.scores[1]}–${gameState.scores[0]} this time.\nSame opening for everyone. Can you beat it?`;
        const outcome = await shareOrCopy(dailyText, 'https://www.jackattackstreets.com/ayo/', `Ayò Daily #${num}`);
        if (outcome === 'copied') {
          setShareCopied(true);
          setTimeout(() => setShareCopied(false), 2400);
        }
        return;
      }
      const text = humanWon
        ? `🐚 I just beat ${opponent.name} (${gameState.scores[0]}–${gameState.scores[1]}) in Ayò Ọlọ́pọ́n! Can you outcalculate the Ọpọ́n?\nhttps://www.jackattackstreets.com/ayo/`
        : `🐚 Just played an intense match of Ayò Ọlọ́pọ́n (${gameState.scores[0]}–${gameState.scores[1]})! Play free in your browser:\nhttps://www.jackattackstreets.com/ayo/`;
      try {
        if (navigator.share) {
          await navigator.share({ title: 'Ayò Ọlọ́pọ́n', text, url: 'https://www.jackattackstreets.com/ayo/' });
          return;
        }
      } catch {}
      try {
        await navigator.clipboard.writeText(text);
        setShareCopied(true);
        setTimeout(() => setShareCopied(false), 2400);
      } catch {}
    };

    return (
      <div className="min-h-screen supports-[height:100svh]:min-h-[100svh] bg-gradient-to-br from-emerald-950 via-green-950 to-slate-950 text-white flex flex-col justify-between p-4 relative overflow-hidden">
        {showGuide && renderPictorialGuide()}
        {showSkins && renderSkinsModal()}

        {/* Capture Impact Callout */}
        {captureFlash && (
          <div className="fixed inset-x-0 top-20 flex justify-center pointer-events-none z-50">
            <div className="bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 font-display font-black text-xl sm:text-2xl px-6 py-2 rounded-full border-4 border-white shadow-2xl animate-bounce">
              {captureFlash}
            </div>
          </div>
        )}

        {/* Top Bar */}
        <header className="max-w-5xl w-full mx-auto flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <button onClick={() => { playAyoClick(); clearAnimTimers(); setScreen('lobby'); }} className="bg-black/45 hover:bg-black/65 px-4 py-2 rounded-full text-xs sm:text-sm font-bold border border-white/20">
              ← Menu
            </button>
            <button onClick={() => setShowGuide(true)} className="bg-black/45 hover:bg-black/65 px-3.5 py-2 rounded-full text-xs sm:text-sm font-bold border border-white/20">
              ❓<span className="sr-only sm:not-sr-only"> Rules</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                playAyoClick();
                setSowPace((p) => (p === 'slow' ? 'steady' : p === 'steady' ? 'brisk' : 'slow'));
              }}
              className="bg-black/45 hover:bg-black/65 px-3.5 py-2 rounded-full text-xs sm:text-sm font-bold border border-emerald-400/40 text-emerald-200"
              title="Change sowing speed"
            >
              {sowPace === 'slow' ? '🐢 Relaxed' : sowPace === 'brisk' ? '⚡ Brisk' : '🪵 Classic'}
            </button>
            {/* The tilt only applies to the wide board, so phones don't show the switch. */}
            <button onClick={() => { playAyoClick(); setIs3D(!is3D); }} className="hidden sm:block bg-black/45 hover:bg-black/65 px-3.5 py-2 rounded-full text-xs sm:text-sm font-bold border border-amber-400/40 text-amber-200">
              {is3D ? '🧊 3D View' : '📐 2D View'}
            </button>
            <button onClick={() => setShowSkins(true)} className="bg-black/45 hover:bg-black/65 px-3.5 py-2 rounded-full text-xs sm:text-sm font-bold border border-white/20">
              🎨<span className="sr-only sm:not-sr-only"> Skins</span>
            </button>
            <button onClick={toggleMute} className="bg-black/45 hover:bg-black/65 px-3 py-2 rounded-full text-base border border-white/20" aria-label="Toggle sound">
              {muted ? '🔇' : '🔊'}
            </button>
          </div>
        </header>

        {/* Board Area */}
        <main className="my-auto py-2 sm:py-4">
          {/* Phones keep room for two rows here, so the board stays put when Hint or Skip comes and goes. */}
          <div className="text-center mb-2 sm:mb-4 min-h-[72px] sm:min-h-0 content-center flex items-center justify-center gap-2 sm:gap-2.5 flex-wrap">
            <span aria-live="polite" className="inline-block bg-black/50 border border-white/20 px-3 sm:px-5 py-1.5 sm:py-2 rounded-full text-xs sm:text-base font-bold text-amber-100 shadow-lg">
              {isAnimating
                ? animStepKind === 'scoop'
                  ? `✋ Scooped ${seedsInHand} seed${seedsInHand === 1 ? '' : 's'} — relay sowing...`
                  : `🌱 Sowing... (${seedsInHand} left in hand)`
                : gameState.lastAction}
            </span>
            {canRequestHint && (
              <button
                type="button"
                aria-expanded={moveHint !== null}
                aria-controls="first-match-hint"
                onClick={() => moveHint ? setMoveHint(null) : showMoveHint()}
                className="bg-black/50 hover:bg-black/70 border border-emerald-400/60 text-emerald-100 px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-bold"
              >
                {moveHint ? 'Hide hint' : '💡 Show a move hint'}
              </button>
            )}
            {isAnimating && animLong && (
              <button
                type="button"
                onClick={skipAnimation}
                className="bg-black/50 hover:bg-black/70 border border-amber-400/60 text-amber-200 px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-bold"
              >
                ⏩ Skip
              </button>
            )}
          </div>

          <div id="first-match-hint" role="status" className={moveHint ? 'max-w-lg mx-auto mb-4 text-center text-sm text-emerald-100' : undefined}>
            {moveHint && <><strong>Try pit {moveHint.pit + 1}.</strong> {moveHint.reason}</>}
          </div>

          {renderBoard(
            displayPits,
            displayScores,
            legal,
            canMove,
            (pit) => executeMove(gameState, pit),
            false,
            isPassAndPlay ? 'Òkè (North — Player 2)' : `${opponent.avatar} ${opponent.name} (${opponent.difficulty})`,
            isPassAndPlay ? 'Ìsàlẹ̀ (South — Player 1)' : '😎 You (Ìsàlẹ̀)',
            gameState.winner === null && gameState.turn === 1,
            gameState.winner === null && gameState.turn === 0,
            moveHint?.pit
          )}
        </main>

        {/* Uplifting End-of-Round Overlay */}
        {gameState.winner !== null && (
          <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-[90] p-4 overflow-hidden">
            {humanWon && (
              <div aria-hidden="true" className="absolute inset-0 pointer-events-none">
                {Array.from({ length: 26 }, (_, i) => (
                  <span
                    key={i}
                    className="ayo-confetti"
                    style={{
                      left: `${(i * 37) % 100}%`,
                      animationDelay: `${(i % 9) * 0.12}s`,
                      animationDuration: `${2.2 + (i % 5) * 0.4}s`,
                      background: currentSkin.gradient,
                      border: `1.5px solid ${currentSkin.border}`,
                    }}
                  />
                ))}
              </div>
            )}
            <div className="bg-gradient-to-br from-emerald-950 via-teal-950 to-slate-950 border-4 border-amber-400 rounded-[2.2rem] p-7 sm:p-8 lg:px-12 lg:py-10 max-w-md lg:max-w-4xl w-full text-center shadow-2xl lg:grid lg:grid-cols-2 lg:gap-x-12 lg:gap-y-5 lg:items-center">
              {/* Desktop: headline and buttons on the left, score and daily results on the right. */}
              <div className="lg:col-start-1 lg:row-start-1 lg:self-end">
              <div className="text-7xl lg:text-8xl mb-3 animate-bounce">
                {isPassAndPlay ? '🏆' : humanWon ? '🏆' : gameState.winner === 'draw' ? '🤝' : closeMatch ? '🤝' : '🙌'}
              </div>
              <h2 className="font-display text-4xl sm:text-5xl lg:text-6xl font-black text-amber-300 mb-2">
                {isPassAndPlay
                  ? (gameState.winner === 0 ? 'SOUTH WINS!' : gameState.winner === 1 ? 'NORTH WINS!' : 'NOBLE DRAW!')
                  : humanWon
                    ? 'YOU WON!'
                    : gameState.winner === 'draw'
                      ? 'NOBLE DRAW!'
                      : closeMatch
                        ? 'SO CLOSE!'
                        : 'GOOD GAME!'}
              </h2>
              <p className="text-base lg:text-xl font-bold text-emerald-100 mb-3">
                Final Score: <span className="text-amber-300 font-black tabular-nums">{gameState.scores[0]} – {gameState.scores[1]}</span>
              </p>
              </div>
              <div className="lg:col-start-2 lg:row-start-1 lg:row-span-2">
              <p className="text-xs lg:text-sm italic text-emerald-200/90 bg-black/30 rounded-xl px-3.5 py-2.5 mb-4 border border-white/10">
                {opponent.proverb}
              </p>

              {activeChallenge?.daily && !isPassAndPlay && (
                <div className="mb-4 space-y-2">
                  {humanWon && dailyResult && (
                    <div className="bg-orange-500/25 border-2 border-orange-400 rounded-2xl px-4 py-2 text-orange-100 font-black text-sm">
                      {dailyResult.firstWinToday
                        ? `🎉 Daily #${dailyNumber(activeChallenge.day)} solved!`
                        : `✓ Daily #${dailyNumber(activeChallenge.day)} was already counted today`}
                    </div>
                  )}
                  {!humanWon && (
                    <div className="bg-black/30 border border-white/15 rounded-2xl px-4 py-2 text-emerald-100 text-xs font-bold">
                      Not this time. Your streak is safe until the next UTC day, so try the same puzzle again.
                    </div>
                  )}
                  <DailyStreakBadge game="ayo" refreshKey={dailyStreakVersion} />
                  {humanWon && <StreakReminder game="ayo" context="win" refreshKey={dailyStreakVersion} />}
                </div>
              )}

              {!isPassAndPlay && lastXpEarned > 0 && (
                <div className="inline-block bg-amber-400/20 border border-amber-400/60 text-amber-200 text-xs font-black px-4 py-1.5 rounded-full mb-5">
                  +{lastXpEarned} XP {humanWon ? 'Victory Bonus!' : 'Good Game Bonus!'} • Level {level}
                </div>
              )}

              </div>

              <div className="flex flex-wrap gap-2.5 justify-center lg:col-start-1 lg:row-start-2 lg:self-start">
                <button onClick={() => setScreen('lobby')} className="bg-slate-700 hover:bg-slate-600 text-white font-bold py-3 px-5 rounded-full border-b-4 border-slate-900">
                  Menu
                </button>
                <button onClick={handleShareResult} className="bg-emerald-700 hover:bg-emerald-600 text-white font-bold py-3 px-5 rounded-full border-b-4 border-emerald-900">
                  {shareCopied ? '✓ Copied!' : '📤 Share'}
                </button>
                <button
                  onClick={() => startLocalGame(isPassAndPlay, activeChallenge || undefined)}
                  className="bg-amber-400 hover:bg-amber-300 text-slate-950 font-display font-black py-3 px-6 rounded-full border-b-4 border-amber-600 shadow-xl"
                >
                  {humanWon ? 'Play Again ↺' : '⚡ Rematch!'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // 3. FULL-WIDTH 2-COLUMN DESKTOP LOBBY (Start Game always above the fold!)
  // =========================================================================
  return (
    <div className="min-h-screen bg-gradient-to-br from-emerald-950 via-green-950 to-slate-950 text-white flex flex-col relative overflow-x-hidden">
      {showGuide && renderPictorialGuide()}
      {showSkins && renderSkinsModal()}
      {showTutorial && (
        <AyoTutorial
          onClose={() => setShowTutorial(false)}
          onPlay={(choice) => {
            setShowTutorial(false);
            startLocalGame(false, choice === 'daily' ? dailyPuzzle : undefined);
          }}
        />
      )}

      {/* Top Navigation */}
      <header className="w-full max-w-6xl mx-auto px-4 sm:px-6 pt-4 pb-2 flex items-center justify-between gap-3 flex-wrap">
        <a
          href="/"
          className="bg-black/40 hover:bg-black/60 text-emerald-100 hover:text-white text-xs sm:text-sm font-bold px-4 py-2 rounded-full border border-white/20 transition-all"
        >
          ← All Games
        </a>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => { playAyoClick(); setShowSkins(true); }}
            className="bg-black/40 hover:bg-black/60 text-amber-200 px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-bold border border-amber-400/40"
          >
            {currentSkin.emoji} Skins
          </button>
          <button
            onClick={() => { playAyoClick(); setShowTutorial(true); }}
            className="bg-black/40 hover:bg-black/60 text-emerald-100 px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-bold border border-emerald-400/40"
          >
            🎓 Learn in 60s
          </button>
          <button
            onClick={() => { playAyoClick(); setShowGuide(true); }}
            className="bg-amber-400 hover:bg-amber-300 text-slate-950 px-4 py-1.5 rounded-full text-xs sm:text-sm font-display font-black border-b-4 border-amber-600"
          >
            ❓ Visual Guide
          </button>
          <button onClick={toggleMute} className="bg-black/40 px-3 py-1.5 rounded-full text-sm border border-white/20" aria-label="Toggle sound">
            {muted ? '🔇' : '🔊'}
          </button>
        </div>
      </header>

      {/* Main 2-Column Hub */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-4 flex items-center">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* LEFT: Play Hub */}
          <div className="lg:col-span-7 bg-white/10 backdrop-blur-md p-5 sm:p-7 rounded-[2rem] border-2 border-amber-400/35 shadow-2xl flex flex-col justify-between">
            <div className="mb-4">
              <span className="inline-block bg-amber-400/20 text-amber-300 text-xs font-extrabold uppercase tracking-wider px-3 py-1 rounded-full border border-amber-400/40 mb-2">
                Traditional Yorùbá Strategy • 3D &amp; Online
              </span>
              <h1 className="font-display text-4xl sm:text-5xl font-black tracking-tight text-white">
                🐚 AYÒ ỌLỌ́PỌ́N
              </h1>
              <p className="text-xs sm:text-sm text-emerald-100/90 mt-1">
                Pure calculation, wooden percussion, and classic African Mancala — play solo, pass &amp; play, or 1v1 online!
              </p>
            </div>

            {/* Daily Ayò: same opening for everyone, streak + countdown */}
            <div id="daily-ayo" className="mb-4 scroll-mt-4 rounded-2xl border-2 border-amber-400/50 bg-black/25 p-3.5">
              <div className="flex items-center justify-between gap-3">
                <div className="text-left min-w-0">
                  <div className="text-xs font-extrabold uppercase tracking-wider text-amber-300">📅 Daily Ayò #{dailyNumber(todayKey)}</div>
                  <div className="text-xs text-emerald-100/90">Same opening for everyone. Beat Fadeyi.</div>
                </div>
                <button
                  onClick={() => { playAyoClick(); startLocalGame(false, dailyPuzzle); }}
                  className="bg-amber-400 hover:bg-amber-300 text-slate-950 font-display font-black text-sm px-4 py-2 rounded-xl border-b-4 border-amber-600 shrink-0"
                >
                  {getDailyStatus('ayo', todayKey).solvedToday ? 'Play again ▶' : 'Play ▶'}
                </button>
              </div>
              <DailyStreakBadge game="ayo" refreshKey={dailyStreakVersion} className="mt-2 !py-1.5" />
              <StreakReminder game="ayo" context="menu" refreshKey={dailyStreakVersion} className="mt-2" />
            </div>

            {/* Mode Tabs */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4">
              {[
                { id: 'ai' as const, label: '🥁 vs AI' },
                { id: 'online' as const, label: '🌐 Online 1v1' },
                { id: 'local' as const, label: '👫 Pass & Play' },
                { id: 'challenge' as const, label: '🧩 Challenges' },
              ].map((t) => (
                <button
                  key={t.id}
                  onClick={() => { playAyoClick(); setModeTab(t.id); }}
                  className={`py-2.5 px-2 rounded-xl font-bold text-xs sm:text-sm border-b-4 transition-all ${
                    modeTab === t.id
                      ? 'bg-amber-400 border-amber-600 text-slate-950 scale-[1.02]'
                      : 'bg-emerald-900/80 border-emerald-950 text-emerald-100 hover:bg-emerald-800'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* Mode Body */}
            {modeTab === 'ai' && (
              <div className="space-y-4 bg-black/25 p-4 rounded-2xl border border-white/10">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-emerald-200 mb-2">Choose Opponent</p>
                  <div className="grid grid-cols-3 gap-2">
                    {AI_OPPONENTS.map((opp, idx) => (
                      <button
                        key={opp.id}
                        onClick={() => { playAyoClick(); setSelectedOppIdx(idx); }}
                        className={`p-3 rounded-xl border-2 text-center transition-all ${
                          selectedOppIdx === idx
                            ? 'bg-amber-400/20 border-amber-400 text-white'
                            : 'bg-white/5 border-white/10 text-emerald-100 hover:bg-white/10'
                        }`}
                      >
                        <div className="text-2xl mb-1">{opp.avatar}</div>
                        <div className="font-display font-black text-sm">{opp.name}</div>
                        <div className="text-[10px] uppercase tracking-wider text-amber-300 font-bold">{opp.difficulty}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1 bg-black/30 p-1 rounded-xl border border-white/10">
                    {([
                      { id: 'yoruba_ayo' as const, label: 'Traditional Ayò' },
                      { id: 'street_ayo' as const, label: 'Street Ayò (4s)' },
                      { id: 'oware' as const, label: 'Oware (2–3)' },
                    ]).map((rs) => (
                      <button
                        key={rs.id}
                        onClick={() => { playAyoClick(); setRuleSet(rs.id); }}
                        aria-pressed={ruleSet === rs.id}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold ${ruleSet === rs.id ? 'bg-emerald-600 text-white' : 'text-emerald-200'}`}
                      >
                        {rs.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <div className="flex items-center gap-1 bg-black/30 p-1 rounded-xl border border-white/10" aria-label="Sowing pace">
                      {([
                        { id: 'slow' as const, label: 'Relaxed' },
                        { id: 'steady' as const, label: 'Classic' },
                        { id: 'brisk' as const, label: 'Brisk' },
                      ]).map((p) => (
                        <button
                          key={p.id}
                          onClick={() => { playAyoClick(); setSowPace(p.id); }}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-bold ${sowPace === p.id ? 'bg-amber-400 text-slate-950' : 'text-emerald-200'}`}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                    <button onClick={() => setIs3D(!is3D)} className="text-xs font-bold text-amber-200 bg-black/30 px-3 py-2 rounded-xl border border-white/10">
                      {is3D ? '3D' : '2D'}
                    </button>
                  </div>
                </div>

                <button
                  onClick={() => startLocalGame(false)}
                  className="w-full bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 text-slate-950 font-display font-black py-3.5 px-6 rounded-2xl text-xl border-b-4 border-orange-700 shadow-xl transition-all hover:scale-[1.01]"
                >
                  START MATCH vs {opponent.name.toUpperCase()} ▶
                </button>
              </div>
            )}

            {modeTab === 'online' && (
              <div className="space-y-3 bg-black/25 p-4 rounded-2xl border border-white/10">
                <div>
                  <label className="block text-xs font-bold uppercase text-emerald-200 mb-1">Your Nickname</label>
                  <input
                    type="text"
                    maxLength={16}
                    value={nickname}
                    onChange={(e) => { setNickname(e.target.value); saveNickname(e.target.value); }}
                    placeholder="Enter nickname"
                    className="w-full px-4 py-2.5 rounded-xl bg-emerald-950/90 border-2 border-emerald-500/40 focus:border-amber-400 focus:outline-none text-white font-bold text-sm"
                  />
                </div>
                {onlineErr && <p className="text-xs font-bold text-red-200 bg-red-800/60 px-3 py-1.5 rounded-lg">⚠️ {onlineErr}</p>}
                <button
                  onClick={handleCreateRoom}
                  disabled={onlineBusy}
                  className="w-full bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 text-slate-950 font-display font-black py-3 rounded-xl text-lg border-b-4 border-orange-700"
                >
                  {onlineBusy ? 'Creating Room...' : '✨ Create 1v1 Room & Invite Friend'}
                </button>
                <div className="flex gap-2">
                  <input
                    type="text"
                    maxLength={6}
                    value={joinInput}
                    onChange={(e) => setJoinInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                    onKeyDown={(e) => { if (e.key === 'Enter' && joinInput.length >= 4) openOnlineRoom(joinInput); }}
                    placeholder="ROOM CODE"
                    className="flex-1 px-4 py-2.5 rounded-xl bg-emerald-950/90 border-2 border-emerald-500/40 focus:border-amber-400 focus:outline-none text-white font-display font-black tracking-widest uppercase text-center text-sm"
                  />
                  <button onClick={() => openOnlineRoom(joinInput)} className="bg-emerald-600 hover:bg-emerald-500 text-white font-display font-black px-5 py-2.5 rounded-xl border-b-4 border-emerald-800 text-sm">
                    Join ▶
                  </button>
                </div>
              </div>
            )}

            {modeTab === 'local' && (
              <div className="space-y-4 bg-black/25 p-4 rounded-2xl border border-white/10">
                <p className="text-sm text-emerald-100">
                  Play face-to-face on one screen! <strong>Ìsàlẹ̀ (South)</strong> controls the bottom row and <strong>Òkè (North)</strong> controls the top row.
                </p>
                <button
                  onClick={() => startLocalGame(true)}
                  className="w-full bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 font-display font-black py-3.5 rounded-2xl text-xl border-b-4 border-orange-700 shadow-xl"
                >
                  START PASS &amp; PLAY ▶
                </button>
              </div>
            )}

            {modeTab === 'challenge' && (
              <div className="space-y-2.5 bg-black/25 p-4 rounded-2xl border border-white/10">
                {AYO_CHALLENGES.map((ch) => (
                  <button
                    key={ch.id}
                    onClick={() => startLocalGame(false, ch)}
                    className="w-full text-left bg-white/10 hover:bg-white/15 p-3.5 rounded-xl border border-white/15 flex items-center justify-between gap-3 transition-all"
                  >
                    <div>
                      <div className="font-display font-black text-amber-300 text-base">🧩 {ch.title}</div>
                      <div className="text-xs text-emerald-100">{ch.subtitle}</div>
                    </div>
                    <span className="bg-amber-400 text-slate-950 font-black text-xs px-3 py-1.5 rounded-full shrink-0">
                      Play ▶
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* RIGHT: Profile, XP, Cultural Proverb & Quick Guide */}
          <div className="lg:col-span-5 flex flex-col gap-4 justify-between">
            <div className="bg-white/10 backdrop-blur-md p-5 rounded-[2rem] border-2 border-white/15 shadow-2xl">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <div className="text-xs uppercase font-bold text-amber-300">Your Ọpọ́n Rank</div>
                  <div className="font-display text-2xl font-black">Level {level} Strategist</div>
                </div>
                <div className="text-3xl">{currentSkin.emoji}</div>
              </div>
              <div className="w-full h-2.5 bg-black/40 rounded-full overflow-hidden mb-1.5">
                <div className="h-full bg-gradient-to-r from-amber-400 to-emerald-400 rounded-full" style={{ width: `${xpInLevel}%` }} />
              </div>
              <div className="flex justify-between text-xs text-emerald-200 mb-4 tabular-nums">
                <span>{xpInLevel} / 100 XP to Level {level + 1}</span>
                <span>{profile.wins}W / {profile.games} Played</span>
              </div>

              <button
                onClick={() => { playAyoClick(); setShowSkins(true); }}
                className="w-full bg-emerald-800 hover:bg-emerald-700 text-white font-bold py-2.5 rounded-xl border-b-4 border-emerald-950 text-sm"
              >
                🎨 Customize Seed Skins ({SEED_SKINS.filter(s => level >= s.unlockLevel).length}/{SEED_SKINS.length} Unlocked)
              </button>
            </div>

            <div className="bg-white/10 backdrop-blur-md p-5 rounded-[2rem] border-2 border-white/15 shadow-2xl flex-1 flex flex-col justify-between">
              <div>
                <div className="text-xs font-extrabold uppercase tracking-wider text-amber-300 mb-1.5">Yorùbá Wisdom</div>
                <p className="text-sm italic text-emerald-50 leading-relaxed mb-3">
                  {opponent.proverb}
                </p>
                <div className="text-xs text-emerald-200 space-y-1">
                  <p>• <strong>48 seeds</strong> across 12 carved pits — zero luck, pure skill.</p>
                  <p>• First to <strong>25 captured seeds</strong> wins the Ọpọ́n!</p>
                </div>
              </div>
              <a
                href="/ayo-rules/"
                className="mt-4 inline-block text-center bg-black/35 hover:bg-black/55 text-amber-300 font-bold text-xs py-2.5 rounded-xl border border-amber-400/30"
              >
                📖 Read Full Ayò Ọlọ́pọ́n Strategy Guide →
              </a>
            </div>
          </div>
        </div>
      </main>
      <LegalLinks rules="/ayo-rules/" />
    </div>
  );
};

export default AyoApp;
