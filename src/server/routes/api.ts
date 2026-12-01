import { Hono } from "hono";
import { context, reddit } from "@devvit/web/server";
import type {
  DailyOverviewResponse,
  GameStateResponse,
  GuessRequest,
  GuessResponse,
  PublicRound,
  RoundOutcome,
  ShareScoreResponse,
} from "../../shared/types";
import { ROUNDS_PER_DAY } from "../../shared/clusters";
import {
  calculateRoundScore,
  formatShareComment,
  getCasefileNumber,
  getUtcDateKey,
} from "../../shared/gameLogic";
import { getOrCreateDailyPuzzle } from "../core/dailyPuzzle";
import {
  finalizeCompletedDailyRun,
  getLeaderboards,
  getPlayerProgress,
  getPlayerStats,
  getPlayersTodayCount,
  hasUserSharedOnPost,
  markUserSharedOnPost,
  recordCommunityRoundAttempt,
  savePlayerProgress,
} from "../core/storage";

export const api = new Hono();

async function resolveCurrentPlayer(): Promise<{ userId: string; username: string }> {
  const userId = context.userId ?? "anonymous";
  let username = "detective";
  try {
    const resolved = await reddit.getCurrentUsername();
    if (resolved && resolved.trim().length > 0) {
      username = resolved.trim();
    }
  } catch {
    username = userId === "anonymous" ? "guest" : `user_${userId.slice(-6)}`;
  }
  return { userId, username };
}

/**
 * Lightweight endpoint for the inline feed splash card (splash.html).
 * Keeps inline load fast without blocking on multi-subreddit fetches.
 */
api.get("/overview", async (c) => {
  const dateKey = getUtcDateKey();
  const { userId, username } = await resolveCurrentPlayer();

  const [playersToday, stats, progress] = await Promise.all([
    getPlayersTodayCount(dateKey),
    getPlayerStats(userId, username),
    getPlayerProgress(dateKey, userId),
  ]);

  const response: DailyOverviewResponse = {
    dateKey,
    casefileNumber: getCasefileNumber(dateKey),
    playersToday,
    username,
    completedToday: progress.completed,
    todayScore: progress.completed ? progress.totalScore : null,
    todayCorrect: progress.completed ? progress.correctCount : null,
    stats,
  };

  return c.json(response);
});

/**
 * Full game state for the expanded game view (game.html).
 * Never exposes correctSubreddit or permalink for unanswered rounds.
 */
api.get("/game", async (c) => {
  try {
    const dateKey = getUtcDateKey();
    const { userId, username } = await resolveCurrentPlayer();
    const puzzle = await getOrCreateDailyPuzzle(dateKey);

    const [progress, stats, boards, hasSharedToday] = await Promise.all([
      getPlayerProgress(dateKey, userId),
      getPlayerStats(userId, username),
      getLeaderboards(dateKey, username),
      hasUserSharedOnPost(context.postId, userId),
    ]);

    const publicRounds: PublicRound[] = puzzle.rounds.map((r) => ({
      index: r.index,
      caseCode: r.caseCode,
      clusterLabel: r.clusterLabel,
      sanitizedTitle: r.sanitizedTitle,
      choices: r.choices,
    }));

    const payload: GameStateResponse = {
      dateKey: puzzle.dateKey,
      casefileNumber: puzzle.casefileNumber,
      username,
      rounds: publicRounds,
      outcomes: progress.outcomes,
      completed: progress.completed,
      totalScore: progress.totalScore,
      correctCount: progress.correctCount,
      hasSharedToday,
      playersToday: boards.playersToday,
      stats,
      dailyLeaderboard: boards.daily,
      allTimeLeaderboard: boards.allTime,
      userDailyRank: boards.userDailyRank,
    };

    return c.json(payload);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to load daily casefile.";
    return c.json({ error: msg }, 500);
  }
});

/**
 * Submit a guess for a single round (server-authoritative scoring + streak + leaderboard).
 */
api.post("/guess", async (c) => {
  try {
    const body: GuessRequest = await c.req.json();
    const roundIndex = Number(body.roundIndex);
    const choice = typeof body.choice === "string" ? body.choice.trim() : "";
    const elapsedMs = typeof body.elapsedMs === "number" && Number.isFinite(body.elapsedMs)
      ? Math.max(0, body.elapsedMs)
      : 20_000;

    if (!Number.isInteger(roundIndex) || roundIndex < 0 || roundIndex >= ROUNDS_PER_DAY) {
      return c.json({ error: "Invalid round index." }, 400);
    }
    if (!choice) {
      return c.json({ error: "Missing choice." }, 400);
    }

    const dateKey = getUtcDateKey();
    const { userId, username } = await resolveCurrentPlayer();
    const puzzle = await getOrCreateDailyPuzzle(dateKey);
    const targetRound = puzzle.rounds[roundIndex];

    if (!targetRound) {
      return c.json({ error: "Round not found." }, 404);
    }

    const progress = await getPlayerProgress(dateKey, userId);

    // Idempotent check: if this round was already answered, return the existing outcome
    const existingOutcome = progress.outcomes.find((o) => o.index === roundIndex);
    if (existingOutcome) {
      const [stats, boards] = await Promise.all([
        getPlayerStats(userId, username),
        getLeaderboards(dateKey, username),
      ]);
      const idempotentResp: GuessResponse = {
        outcome: existingOutcome,
        completed: progress.completed,
        totalScore: progress.totalScore,
        correctCount: progress.correctCount,
        stats,
        dailyLeaderboard: boards.daily,
        allTimeLeaderboard: boards.allTime,
        userDailyRank: boards.userDailyRank,
      };
      return c.json(idempotentResp);
    }

    // Enforce sequential order so players cannot skip ahead
    if (roundIndex !== progress.outcomes.length) {
      return c.json({ error: `Expected round ${progress.outcomes.length}, received ${roundIndex}.` }, 409);
    }

    const isValidOption = targetRound.choices.some(
      (opt) => opt.toLowerCase() === choice.toLowerCase(),
    );
    if (!isValidOption) {
      return c.json({ error: "Choice is not one of this dispatch's 4 options." }, 400);
    }

    // Count consecutive correct answers immediately preceding this round
    let priorConsecutive = 0;
    for (let i = progress.outcomes.length - 1; i >= 0; i -= 1) {
      if (progress.outcomes[i]?.isCorrect) {
        priorConsecutive += 1;
      } else {
        break;
      }
    }

    const isCorrect = choice.toLowerCase() === targetRound.correctSubreddit.toLowerCase();
    const scored = calculateRoundScore(isCorrect, elapsedMs, priorConsecutive);
    const communityStats = await recordCommunityRoundAttempt(dateKey, roundIndex, isCorrect);

    const outcome: RoundOutcome = {
      index: roundIndex,
      chosenSubreddit: choice,
      correctSubreddit: targetRound.correctSubreddit,
      isCorrect,
      elapsedMs: Math.round(elapsedMs),
      basePoints: scored.basePoints,
      speedBonus: scored.speedBonus,
      comboBonus: scored.comboBonus,
      roundScore: scored.roundScore,
      permalink: targetRound.permalink,
      upvotes: targetRound.upvotes,
      communityAccuracyPct: communityStats.accuracyPct,
      communityAttempts: communityStats.attempts,
    };

    progress.outcomes.push(outcome);
    progress.totalScore += outcome.roundScore;
    if (isCorrect) {
      progress.correctCount += 1;
    }
    progress.completed = progress.outcomes.length >= ROUNDS_PER_DAY;

    await savePlayerProgress(dateKey, userId, progress);

    const stats = progress.completed
      ? await finalizeCompletedDailyRun({
          dateKey,
          userId,
          username,
          totalScore: progress.totalScore,
        })
      : await getPlayerStats(userId, username);

    const boards = await getLeaderboards(dateKey, username);

    const response: GuessResponse = {
      outcome,
      completed: progress.completed,
      totalScore: progress.totalScore,
      correctCount: progress.correctCount,
      stats,
      dailyLeaderboard: boards.daily,
      allTimeLeaderboard: boards.allTime,
      userDailyRank: boards.userDailyRank,
    };

    return c.json(response);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to submit guess.";
    return c.json({ error: msg }, 500);
  }
});

/**
 * Explicit manual action: post spoiler-free daily Case Report as a comment on the post.
 * Attempts runAs: 'USER' first (per Devvit user-action policy), gracefully falls back to
 * app-account comment with explicit player credit if user consent isn't available yet.
 */
api.post("/share", async (c) => {
  const rawPostId = context.postId;
  if (!rawPostId || !rawPostId.startsWith("t3_")) {
    return c.json({ error: "No active post context to comment on." }, 400);
  }
  const postId: `t3_${string}` = `t3_${rawPostId.slice(3)}`;

  const dateKey = getUtcDateKey();
  const { userId, username } = await resolveCurrentPlayer();
  const progress = await getPlayerProgress(dateKey, userId);

  if (!progress.completed) {
    return c.json({ error: "Finish all 5 dispatches before filing your Case Report." }, 400);
  }

  const stats = await getPlayerStats(userId, username);
  const casefileNumber = getCasefileNumber(dateKey);

  const shareTextUser = formatShareComment({
    casefileNumber,
    dateKey,
    outcomes: progress.outcomes,
    totalScore: progress.totalScore,
    correctCount: progress.correctCount,
    currentStreak: Math.max(1, stats.currentStreak),
  });

  const alreadyShared = await hasUserSharedOnPost(postId, userId);
  if (alreadyShared) {
    const resp: ShareScoreResponse = {
      ok: true,
      alreadyShared: true,
      postedAsUser: false,
      commentId: null,
      shareText: shareTextUser,
      message: "You already filed your Case Report on this post.",
    };
    return c.json(resp);
  }

  // Try posting as the player first (requires SUBMIT_COMMENT in devvit.json asUser)
  try {
    const comment = await reddit.submitComment({
      id: postId,
      text: shareTextUser,
      runAs: "USER",
    });
    await markUserSharedOnPost(postId, userId, comment.id);
    const resp: ShareScoreResponse = {
      ok: true,
      alreadyShared: false,
      postedAsUser: true,
      commentId: comment.id,
      shareText: shareTextUser,
      message: "Case Report posted to the thread under your account.",
    };
    return c.json(resp);
  } catch (userErr) {
    console.warn("[sub-or-not] runAs USER comment unavailable, falling back to app comment:", userErr);
  }

  // Graceful fallback: post from app account with clear player attribution
  const attributedText = formatShareComment({
    casefileNumber,
    dateKey,
    outcomes: progress.outcomes,
    totalScore: progress.totalScore,
    correctCount: progress.correctCount,
    currentStreak: Math.max(1, stats.currentStreak),
    attributedUsername: username,
  });

  try {
    const comment = await reddit.submitComment({
      id: postId,
      text: attributedText,
    });
    await markUserSharedOnPost(postId, userId, comment.id);
    const resp: ShareScoreResponse = {
      ok: true,
      alreadyShared: false,
      postedAsUser: false,
      commentId: comment.id,
      shareText: attributedText,
      message: `Case Report posted to the thread (credited to u/${username}).`,
    };
    return c.json(resp);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Could not post comment right now.";
    return c.json({ error: msg }, 500);
  }
});
