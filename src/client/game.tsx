import React, { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { navigateTo, showToast } from "@devvit/web/client";
import type {
  GameStateResponse,
  GuessResponse,
  RoundOutcome,
  ShareScoreResponse,
} from "../shared/types";
import { ROUNDS_PER_DAY } from "../shared/clusters";
import {
  formatShareComment,
  getDetectiveRankTitle,
  sumOutcomeScores,
  SPEED_WINDOW_MS,
} from "../shared/gameLogic";
import {
  ExternalArrowIcon,
  FlameIcon,
  SignalSealEmblem,
  TrophyIcon,
  VolumeIcon,
} from "./components/DeskIcons";
import { LeaderboardPanel } from "./components/LeaderboardPanel";
import {
  isSoundMuted,
  playCasefileCompleteSound,
  playClickSound,
  playCorrectSound,
  playWrongSound,
  toggleSoundMuted,
} from "./lib/sound";
import "./styles.css";

function GameApp(): React.ReactElement {
  const [game, setGame] = useState<GameStateResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Active round index (0..4) and whether we're viewing the final debrief screen
  const [activeIndex, setActiveIndex] = useState(0);
  const [showSummary, setShowSummary] = useState(false);
  const [showBoardModal, setShowBoardModal] = useState(false);

  // Per-round timer for speed bonus meter
  const roundStartRef = useRef<number>(Date.now());
  const [elapsedMs, setElapsedMs] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [muted, setMuted] = useState(isSoundMuted());

  const loadGame = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/game");
      const data = await res.json();
      if (!res.ok) {
        throw new Error(typeof data?.error === "string" ? data.error : "Could not load casefile.");
      }
      const parsed: GameStateResponse = data;
      setGame(parsed);
      if (parsed.completed) {
        setShowSummary(true);
        setActiveIndex(ROUNDS_PER_DAY - 1);
      } else {
        setShowSummary(false);
        setActiveIndex(Math.min(parsed.outcomes.length, ROUNDS_PER_DAY - 1));
        roundStartRef.current = Date.now();
        setElapsedMs(0);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to reach the signal desk.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadGame();
  }, [loadGame]);

  const currentRound = game?.rounds[activeIndex] ?? null;
  const currentOutcome: RoundOutcome | null =
    game?.outcomes.find((o) => o.index === activeIndex) ?? null;

  // Tick speed bonus gauge only while waiting for the player's answer on the current round
  useEffect(() => {
    if (!game || showSummary || currentOutcome || submitting) return;
    roundStartRef.current = Date.now();
    setElapsedMs(0);

    const timer = window.setInterval(() => {
      setElapsedMs(Date.now() - roundStartRef.current);
    }, 100);
    return () => window.clearInterval(timer);
  }, [game, activeIndex, showSummary, currentOutcome, submitting]);

  const submitGuess = useCallback(
    async (choice: string) => {
      if (!game || !currentRound || currentOutcome || submitting) return;
      playClickSound();
      setSubmitting(true);
      const measuredMs = Date.now() - roundStartRef.current;

      try {
        const res = await fetch("/api/guess", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            roundIndex: currentRound.index,
            choice,
            elapsedMs: measuredMs,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(typeof data?.error === "string" ? data.error : "Guess failed.");
        }
        const payload: GuessResponse = data;

        if (payload.outcome.isCorrect) {
          const combo = payload.outcome.comboBonus > 0 ? Math.round(payload.outcome.comboBonus / 25) : 0;
          playCorrectSound(combo);
        } else {
          playWrongSound();
        }

        setGame((prev) => {
          if (!prev) return prev;
          const nextOutcomes = [...prev.outcomes.filter((o) => o.index !== payload.outcome.index), payload.outcome];
          return {
            ...prev,
            outcomes: nextOutcomes,
            completed: payload.completed,
            totalScore: payload.totalScore,
            correctCount: payload.correctCount,
            stats: payload.stats,
            dailyLeaderboard: payload.dailyLeaderboard,
            allTimeLeaderboard: payload.allTimeLeaderboard,
            userDailyRank: payload.userDailyRank,
            playersToday: payload.dailyLeaderboard.length > prev.playersToday
              ? payload.dailyLeaderboard.length
              : prev.playersToday,
          };
        });
      } catch (err) {
        showToast({
          text: err instanceof Error ? err.message : "Could not record your guess.",
          appearance: "neutral",
        });
      } finally {
        setSubmitting(false);
      }
    },
    [game, currentRound, currentOutcome, submitting],
  );

  const handleNext = useCallback(() => {
    if (!game) return;
    playClickSound();
    if (activeIndex + 1 >= ROUNDS_PER_DAY) {
      playCasefileCompleteSound();
      setShowSummary(true);
    } else {
      setActiveIndex(activeIndex + 1);
    }
  }, [game, activeIndex]);

  // Keyboard shortcuts: 1-4 to pick choice, Enter/Space to advance
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (!game || showSummary || showBoardModal) return;
      if (!currentOutcome && currentRound) {
        const idx = ["1", "2", "3", "4"].indexOf(e.key);
        const choice = idx >= 0 ? currentRound.choices[idx] : undefined;
        if (choice) {
          e.preventDefault();
          void submitGuess(choice);
        }
      } else if (currentOutcome && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        handleNext();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [game, showSummary, showBoardModal, currentOutcome, currentRound, submitGuess, handleNext]);

  const handleShareComment = async (): Promise<void> => {
    if (!game || !game.completed || sharing) return;
    setSharing(true);
    try {
      const res = await fetch("/api/share", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(typeof data?.error === "string" ? data.error : "Share failed.");
      }
      const payload: ShareScoreResponse = data;
      setGame((prev) => (prev ? { ...prev, hasSharedToday: true } : prev));
      showToast({
        text: payload.message,
        appearance: "success",
      });
    } catch (err) {
      showToast({
        text: err instanceof Error ? err.message : "Could not post Case Report.",
        appearance: "neutral",
      });
    } finally {
      setSharing(false);
    }
  };

  const handleCopyCard = async (): Promise<void> => {
    if (!game || !game.completed) return;
    const text = formatShareComment({
      casefileNumber: game.casefileNumber,
      dateKey: game.dateKey,
      outcomes: game.outcomes,
      totalScore: sumOutcomeScores(game.outcomes),
      correctCount: game.correctCount,
      currentStreak: Math.max(1, game.stats.currentStreak),
    });
    try {
      await navigator.clipboard.writeText(text);
      showToast({ text: "Case Report copied to clipboard!", appearance: "success" });
    } catch {
      showToast({ text: "Clipboard unavailable in this view.", appearance: "neutral" });
    }
  };

  const handleOpenPost = (url: string): void => {
    try {
      navigateTo(url);
    } catch {
      showToast({ text: "Could not open source post.", appearance: "neutral" });
    }
  };

  // --- Loading State ---
  if (loading) {
    return (
      <main className="paper-grid h-dvh w-full flex flex-col items-center justify-center p-4 gap-3">
        <SignalSealEmblem size={48} />
        <div className="font-mono-desk text-xs uppercase tracking-[0.16em] text-[#5C554B]">
          Intercepting today&apos;s live dispatches...
        </div>
      </main>
    );
  }

  // --- Error State ---
  if (error || !game) {
    return (
      <main className="paper-grid h-dvh w-full flex items-center justify-center p-4">
        <div className="desk-card max-w-md w-full rounded-lg p-5 flex flex-col gap-3 text-center">
          <div className="font-mono-desk text-xs font-bold uppercase text-[#C44229]">
            Signal Interrupted
          </div>
          <p className="font-editorial text-sm text-[#2D2924]">
            {error ?? "Unable to load today's casefile."}
          </p>
          <button
            type="button"
            onClick={() => void loadGame()}
            className="desk-btn rounded bg-[#181613] text-[#FCF9F2] py-2 px-4 text-sm font-bold cursor-pointer"
          >
            Retry Connection
          </button>
        </div>
      </main>
    );
  }

  const speedPct = Math.max(0, Math.min(100, Math.round((1 - elapsedMs / SPEED_WINDOW_MS) * 100)));
  const potentialSpeedBonus = Math.round(speedPct);
  // Displayed total is derived from the answered rounds themselves, so the
  // header can never disagree with the round scores shown on screen.
  const displayScore = sumOutcomeScores(game.outcomes);

  return (
    <main className="paper-grid min-h-dvh w-full flex flex-col items-center px-3 py-2.5 sm:px-4 sm:py-3">
      <div className="w-full max-w-[600px] flex flex-col gap-2.5 sm:gap-3 flex-1">
        {/* Top Editorial Masthead */}
        <header className="desk-card-sm rounded-lg px-3 py-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <SignalSealEmblem size={30} />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="font-editorial font-bold text-base leading-none">Sub or Not?</span>
                <span className="font-mono-desk text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#EFE6D2] border border-[#D8CFC0] text-[#5C554B]">
                  #{game.casefileNumber}
                </span>
              </div>
              <div className="font-mono-desk text-[10px] text-[#5C554B] truncate">
                {game.dateKey} · u/{game.username}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <div
              className="px-2 py-1 rounded bg-[#F5F0E6] border border-[#181613] font-mono-desk text-xs font-bold"
              aria-label={`Current score ${displayScore} points`}
            >
              {displayScore} pts
            </div>

            <div
              className="hidden sm:flex items-center gap-1 px-2 py-1 rounded bg-[#F5F0E6] border border-[#D8CFC0] font-mono-desk text-xs font-bold"
              title={`Best streak: ${game.stats.bestStreak} days`}
            >
              <FlameIcon size={13} />
              <span>{game.stats.currentStreak}</span>
            </div>

            <button
              type="button"
              onClick={() => setShowBoardModal((v) => !v)}
              aria-label="Toggle daily leaderboard"
              className={`p-1.5 rounded border border-[#181613] cursor-pointer transition ${
                showBoardModal ? "bg-[#181613] text-[#FCF9F2]" : "bg-[#FCF9F2] text-[#181613]"
              }`}
            >
              <TrophyIcon size={15} />
            </button>

            <button
              type="button"
              onClick={() => setMuted(toggleSoundMuted())}
              aria-label={muted ? "Unmute sound effects" : "Mute sound effects"}
              className="p-1.5 rounded border border-[#181613] bg-[#FCF9F2] text-[#181613] cursor-pointer"
            >
              <VolumeIcon muted={muted} size={15} />
            </button>
          </div>
        </header>

        {/* Optional Leaderboard Drawer */}
        {showBoardModal && (
          <div className="card-enter">
            <LeaderboardPanel
              daily={game.dailyLeaderboard}
              allTime={game.allTimeLeaderboard}
              userDailyRank={game.userDailyRank}
              playersToday={game.playersToday}
              compact
            />
          </div>
        )}

        {/* 5-Dispatch Progress Pips */}
        <nav aria-label="Casefile rounds progress" className="grid grid-cols-5 gap-1.5">
          {game.rounds.map((r) => {
            const out = game.outcomes.find((o) => o.index === r.index);
            const isCurrent = !showSummary && r.index === activeIndex;
            let pipStyle = "bg-[#FCF9F2] border-[#C9BFA9] text-[#7A7165]";
            if (out?.isCorrect) {
              pipStyle = "bg-[#1F6B48] border-[#181613] text-[#FCF9F2]";
            } else if (out && !out.isCorrect) {
              pipStyle = "bg-[#C44229] border-[#181613] text-[#FCF9F2]";
            } else if (isCurrent) {
              pipStyle = "bg-[#181613] border-[#181613] text-[#FCF9F2]";
            }

            return (
              <button
                key={r.index}
                type="button"
                disabled={!out && !isCurrent}
                onClick={() => {
                  if (out || isCurrent) {
                    setShowSummary(false);
                    setActiveIndex(r.index);
                  }
                }}
                className={`h-7 rounded border font-mono-desk text-[11px] font-bold flex items-center justify-center transition ${pipStyle} ${
                  out ? "cursor-pointer" : "cursor-default"
                }`}
              >
                {out ? (out.isCorrect ? `✓ #${r.index + 1}` : `✕ #${r.index + 1}`) : `#${r.index + 1}`}
              </button>
            );
          })}
        </nav>

        {/* MAIN VIEW: Either Active Dispatch or Completed Case Report */}
        {showSummary ? (
          <section className="card-enter flex flex-col gap-3 pb-3">
            {/* Verdict Summary Card */}
            <div className="desk-card rounded-lg p-4 flex flex-col gap-3">
              <div className="flex items-start justify-between gap-2 border-b border-[#D8CFC0] pb-3">
                <div>
                  <div className="font-mono-desk text-[10px] font-bold tracking-[0.14em] uppercase text-[#C44229]">
                    CASEFILE #{game.casefileNumber} CLOSED
                  </div>
                  <h2 className="font-editorial text-xl sm:text-2xl font-bold mt-0.5">
                    {getDetectiveRankTitle(game.correctCount, displayScore)}
                  </h2>
                </div>
                <div className="text-right font-mono-desk">
                  <div className="text-2xl font-black leading-none text-[#181613]">
                    {displayScore}
                  </div>
                  <div className="text-[10px] uppercase text-[#5C554B] mt-0.5">
                    {game.correctCount}/{ROUNDS_PER_DAY} Cracked
                  </div>
                </div>
              </div>

              {/* Streak & Stats Row */}
              <div className="grid grid-cols-3 gap-2 font-mono-desk text-center">
                <div className="rounded bg-[#F5F0E6] border border-[#D8CFC0] py-2 px-1">
                  <div className="text-sm font-bold text-[#181613] flex items-center justify-center gap-1">
                    <FlameIcon size={14} />
                    {game.stats.currentStreak}d
                  </div>
                  <div className="text-[10px] text-[#5C554B]">Streak</div>
                </div>
                <div className="rounded bg-[#F5F0E6] border border-[#D8CFC0] py-2 px-1">
                  <div className="text-sm font-bold text-[#181613]">{game.stats.bestStreak}d</div>
                  <div className="text-[10px] text-[#5C554B]">Best Streak</div>
                </div>
                <div className="rounded bg-[#F5F0E6] border border-[#D8CFC0] py-2 px-1">
                  <div className="text-sm font-bold text-[#1F6B48]">
                    {game.userDailyRank ? `#${game.userDailyRank}` : "—"}
                  </div>
                  <div className="text-[10px] text-[#5C554B]">Today&apos;s Rank</div>
                </div>
              </div>

              {/* Community Share Actions (Explicit Manual Buttons) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => void handleShareComment()}
                  disabled={sharing || game.hasSharedToday}
                  className={`desk-btn rounded-md py-2.5 px-3 text-xs sm:text-sm font-bold cursor-pointer disabled:opacity-65 ${
                    game.hasSharedToday
                      ? "bg-[#1F6B48] text-[#FCF9F2]"
                      : "bg-[#C44229] hover:bg-[#AE3720] text-[#FCF9F2]"
                  }`}
                >
                  {game.hasSharedToday
                    ? "✓ Case Report Filed in Comments"
                    : sharing
                      ? "Filing Report..."
                      : "Post Case Report to Comments"}
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyCard()}
                  className="desk-btn rounded-md py-2.5 px-3 text-xs sm:text-sm font-bold bg-[#FCF9F2] text-[#181613] cursor-pointer"
                >
                  Copy Spoiler-Free Grid
                </button>
              </div>
            </div>

            {/* Compact Dispatch Log (click any dispatch to open real source post) */}
            <div className="desk-card-sm rounded-lg p-3 flex flex-col gap-2">
              <div className="font-mono-desk text-[11px] font-bold uppercase tracking-wider text-[#5C554B]">
                Today&apos;s 5 Intercepted Dispatches
              </div>
              <div className="flex flex-col gap-1.5">
                {game.rounds.map((r) => {
                  const out = game.outcomes.find((o) => o.index === r.index);
                  if (!out) return null;
                  return (
                    <div
                      key={r.index}
                      className="rounded border border-[#D8CFC0] bg-[#F8F4EC] px-2.5 py-2 flex flex-col gap-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`font-mono-desk text-[11px] font-bold ${
                            out.isCorrect ? "text-[#1F6B48]" : "text-[#C44229]"
                          }`}
                        >
                          {out.isCorrect ? "✓" : "✕"} r/{out.correctSubreddit} (+{out.roundScore})
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="font-mono-desk text-[10px] text-[#5C554B]">
                            {out.communityAccuracyPct}% solved
                          </span>
                          <button
                            type="button"
                            onClick={() => handleOpenPost(out.permalink)}
                            className="inline-flex items-center gap-1 font-mono-desk text-[10px] font-bold text-[#181613] underline cursor-pointer"
                          >
                            Source <ExternalArrowIcon size={11} />
                          </button>
                        </div>
                      </div>
                      <p className="font-editorial text-xs text-[#2D2924] line-clamp-2">
                        &ldquo;{r.sanitizedTitle}&rdquo;
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Embedded Daily & All-Time Leaderboard */}
            <LeaderboardPanel
              daily={game.dailyLeaderboard}
              allTime={game.allTimeLeaderboard}
              userDailyRank={game.userDailyRank}
              playersToday={game.playersToday}
            />
          </section>
        ) : currentRound ? (
          <section key={currentRound.index} className="card-enter flex flex-col gap-3">
            {/* Intercepted Dispatch Headline Card */}
            <article className="desk-card rounded-lg p-4 sm:p-5 relative overflow-hidden">
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <div className="flex items-center gap-2">
                  <span className="font-mono-desk text-[11px] font-bold tracking-[0.12em] uppercase text-[#C44229]">
                    {currentRound.caseCode}
                  </span>
                  <span className="text-[#C9BFA9]">•</span>
                  <span className="font-mono-desk text-[11px] text-[#5C554B]">
                    {currentRound.clusterLabel}
                  </span>
                </div>
                <span className="font-mono-desk text-[11px] font-bold text-[#5C554B]">
                  {currentRound.index + 1} / {ROUNDS_PER_DAY}
                </span>
              </div>

              {/* Speed Bonus Meter (smoothly shrinks over 20s; base 100 pts never expires) */}
              {!currentOutcome && (
                <div className="mb-3" aria-label="Speed bonus meter">
                  <div className="flex items-center justify-between font-mono-desk text-[10px] text-[#5C554B] mb-1">
                    <span>SPEED BONUS</span>
                    <span className="font-bold text-[#B87D1E]">+{potentialSpeedBonus} pts</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[#E8DFCE] overflow-hidden border border-[#D8CFC0]">
                    <div
                      className="h-full bg-[#B87D1E] transition-[width] duration-100"
                      style={{ width: `${speedPct}%` }}
                    />
                  </div>
                </div>
              )}

              {/* The Real Intercepted Headline */}
              <blockquote className="font-editorial text-lg sm:text-[21px] leading-snug text-[#181613] my-1.5 border-l-[3px] border-[#C44229] pl-3.5">
                &ldquo;{currentRound.sanitizedTitle}&rdquo;
              </blockquote>

              {/* Rubber-Stamp Verdict Badge on Reveal */}
              {currentOutcome && (
                <div
                  className={`stamp-animate inline-flex items-center gap-1.5 mt-3 px-2.5 py-1 rounded border-2 font-mono-desk text-xs font-black tracking-wider uppercase ${
                    currentOutcome.isCorrect
                      ? "border-[#1F6B48] text-[#1F6B48] bg-[#EAF5EF]"
                      : "border-[#C44229] text-[#C44229] bg-[#FBECE8]"
                  }`}
                >
                  {currentOutcome.isCorrect
                    ? `CRACKED · +${currentOutcome.roundScore} PTS`
                    : `MISFILED · SOURCE: r/${currentOutcome.correctSubreddit}`}
                </div>
              )}
            </article>

            {/* 4 Plausible Subreddit Choices */}
            <div
              className="grid grid-cols-1 sm:grid-cols-2 gap-2"
              role="group"
              aria-label="Choose the source community"
            >
              {currentRound.choices.map((choice, idx) => {
                const isChosen =
                  currentOutcome?.chosenSubreddit.toLowerCase() === choice.toLowerCase();
                const isCorrectAnswer =
                  currentOutcome?.correctSubreddit.toLowerCase() === choice.toLowerCase();

                let btnClass = "bg-[#FCF9F2] text-[#181613] hover:bg-[#EFE6D2]";
                if (currentOutcome) {
                  if (isCorrectAnswer) {
                    btnClass = "bg-[#1F6B48] text-[#FCF9F2]";
                  } else if (isChosen && !currentOutcome.isCorrect) {
                    btnClass = "bg-[#C44229] text-[#FCF9F2]";
                  } else {
                    btnClass = "bg-[#EFEAE0] text-[#7A7165] opacity-70";
                  }
                }

                return (
                  <button
                    key={choice}
                    type="button"
                    disabled={Boolean(currentOutcome) || submitting}
                    onClick={() => void submitGuess(choice)}
                    className={`desk-btn min-h-[52px] rounded-lg px-3.5 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer disabled:cursor-default ${btnClass}`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`font-mono-desk text-[11px] font-bold w-5 h-5 rounded flex items-center justify-center border shrink-0 ${
                          currentOutcome && (isCorrectAnswer || isChosen)
                            ? "border-[#FCF9F2]/60 text-[#FCF9F2]"
                            : "border-[#181613] bg-[#F5F0E6] text-[#181613]"
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <span className="font-mono-desk text-sm font-bold truncate">r/{choice}</span>
                    </div>

                    {currentOutcome && isCorrectAnswer && (
                      <span className="font-mono-desk text-xs font-black shrink-0">✓</span>
                    )}
                    {currentOutcome && isChosen && !isCorrectAnswer && (
                      <span className="font-mono-desk text-xs font-black shrink-0">✕</span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Post-Guess Intelligence Bar + Next Button */}
            {currentOutcome && (
              <div className="desk-card-sm card-enter rounded-lg p-3 flex flex-col gap-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 font-mono-desk text-xs">
                  <div className="text-[#2D2924]">
                    {currentOutcome.isCorrect ? (
                      <span>
                        Base <b>+{currentOutcome.basePoints}</b> · Speed{" "}
                        <b>+{currentOutcome.speedBonus}</b>
                        {currentOutcome.comboBonus > 0 && (
                          <>
                            {" "}
                            · Hot Streak <b>+{currentOutcome.comboBonus}</b>
                          </>
                        )}
                      </span>
                    ) : (
                      <span>
                        Filed under <b>r/{currentOutcome.correctSubreddit}</b>
                      </span>
                    )}
                  </div>
                  <span className="text-[#5C554B]">
                    Community: <b>{currentOutcome.communityAccuracyPct}%</b> ({currentOutcome.communityAttempts}{" "}
                    {currentOutcome.communityAttempts === 1 ? "player" : "players"})
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#E4DDD0]">
                  <button
                    type="button"
                    onClick={() => handleOpenPost(currentOutcome.permalink)}
                    className="inline-flex items-center gap-1.5 font-mono-desk text-xs font-bold text-[#181613] hover:text-[#C44229] cursor-pointer"
                  >
                    Read Source Post ({currentOutcome.upvotes.toLocaleString("en-US")}↑)
                    <ExternalArrowIcon size={12} />
                  </button>

                  <button
                    type="button"
                    onClick={handleNext}
                    className="desk-btn rounded-md bg-[#181613] hover:bg-[#2E2A25] text-[#FCF9F2] font-bold text-xs sm:text-sm px-4 py-2 cursor-pointer"
                  >
                    {activeIndex + 1 >= ROUNDS_PER_DAY
                      ? "Open Final Case Report →"
                      : `Next Dispatch (#${activeIndex + 2}) →`}
                  </button>
                </div>
              </div>
            )}
          </section>
        ) : null}
      </div>
    </main>
  );
}

const rootEl = document.getElementById("root");
if (rootEl) {
  createRoot(rootEl).render(<GameApp />);
}
