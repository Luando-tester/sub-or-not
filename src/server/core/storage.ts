import { redis } from "@devvit/web/server";
import type { LeaderboardRow, PlayerStats, RoundOutcome } from "../../shared/types";
import { computeUpdatedStreak } from "../../shared/gameLogic";

const PROGRESS_TTL_SECONDS = 14 * 24 * 60 * 60;
const DAILY_LB_TTL_SECONDS = 30 * 24 * 60 * 60;

export type StoredPlayerProgress = {
  dateKey: string;
  outcomes: RoundOutcome[];
  completed: boolean;
  totalScore: number;
  correctCount: number;
};

function statsKey(userId: string): string {
  return `user:stats:v1:${userId}`;
}

function progressKey(dateKey: string, userId: string): string {
  return `user:progress:v1:${dateKey}:${userId}`;
}

function dailyLeaderboardKey(dateKey: string): string {
  return `lb:daily:v1:${dateKey}`;
}

function allTimeLeaderboardKey(): string {
  return "lb:alltime:v1";
}

function communityRoundStatsKey(dateKey: string): string {
  return `stats:community:v1:${dateKey}`;
}

function shareGuardKey(postId: string, userId: string): string {
  return `shared:v1:${postId}:${userId}`;
}

export async function getPlayerStats(userId: string, username: string): Promise<PlayerStats> {
  const raw = await redis.hGetAll(statsKey(userId));
  return {
    username,
    currentStreak: Number(raw.currentStreak ?? "0") || 0,
    bestStreak: Number(raw.bestStreak ?? "0") || 0,
    gamesPlayed: Number(raw.gamesPlayed ?? "0") || 0,
    totalScore: Number(raw.totalScore ?? "0") || 0,
    lastPlayedDate: raw.lastPlayedDate && raw.lastPlayedDate.length > 0 ? raw.lastPlayedDate : null,
  };
}

export async function getPlayerProgress(
  dateKey: string,
  userId: string,
): Promise<StoredPlayerProgress> {
  const raw = await redis.get(progressKey(dateKey, userId));
  if (raw) {
    try {
      const parsed: StoredPlayerProgress = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.outcomes)) {
        return parsed;
      }
    } catch {
      // Fallback to empty progress
    }
  }
  return {
    dateKey,
    outcomes: [],
    completed: false,
    totalScore: 0,
    correctCount: 0,
  };
}

export async function savePlayerProgress(
  dateKey: string,
  userId: string,
  progress: StoredPlayerProgress,
): Promise<void> {
  const key = progressKey(dateKey, userId);
  await redis.set(key, JSON.stringify(progress));
  await redis.expire(key, PROGRESS_TTL_SECONDS);
}

export async function recordCommunityRoundAttempt(
  dateKey: string,
  roundIndex: number,
  isCorrect: boolean,
): Promise<{ attempts: number; accuracyPct: number }> {
  const key = communityRoundStatsKey(dateKey);
  const attempts = await redis.hIncrBy(key, `r${roundIndex}:attempts`, 1);
  const correct = isCorrect
    ? await redis.hIncrBy(key, `r${roundIndex}:correct`, 1)
    : Number((await redis.hGet(key, `r${roundIndex}:correct`)) ?? "0") || 0;
  await redis.expire(key, DAILY_LB_TTL_SECONDS);
  const accuracyPct = attempts > 0 ? Math.round((correct / attempts) * 100) : 0;
  return { attempts, accuracyPct };
}

export async function finalizeCompletedDailyRun(params: {
  dateKey: string;
  userId: string;
  username: string;
  totalScore: number;
}): Promise<PlayerStats> {
  const { dateKey, userId, username, totalScore } = params;
  const existing = await getPlayerStats(userId, username);

  // Guard against double-counting if already finalized today
  if (existing.lastPlayedDate === dateKey) {
    return existing;
  }

  const streak = computeUpdatedStreak(
    existing.currentStreak,
    existing.bestStreak,
    existing.lastPlayedDate,
    dateKey,
  );

  const updated: PlayerStats = {
    username,
    currentStreak: streak.currentStreak,
    bestStreak: streak.bestStreak,
    gamesPlayed: existing.gamesPlayed + 1,
    totalScore: existing.totalScore + totalScore,
    lastPlayedDate: dateKey,
  };

  await redis.hSet(statsKey(userId), {
    username: updated.username,
    currentStreak: String(updated.currentStreak),
    bestStreak: String(updated.bestStreak),
    gamesPlayed: String(updated.gamesPlayed),
    totalScore: String(updated.totalScore),
    lastPlayedDate: dateKey,
  });

  const dKey = dailyLeaderboardKey(dateKey);
  await redis.zAdd(dKey, { member: username, score: totalScore });
  await redis.expire(dKey, DAILY_LB_TTL_SECONDS);

  await redis.zAdd(allTimeLeaderboardKey(), {
    member: username,
    score: updated.totalScore,
  });

  return updated;
}

export async function getLeaderboards(
  dateKey: string,
  currentUsername: string,
): Promise<{
  daily: readonly LeaderboardRow[];
  allTime: readonly LeaderboardRow[];
  playersToday: number;
  userDailyRank: number | null;
}> {
  const dKey = dailyLeaderboardKey(dateKey);
  const aKey = allTimeLeaderboardKey();

  const [dailyRaw, allTimeRaw, playersToday] = await Promise.all([
    redis.zRange(dKey, 0, 9, { by: "rank", reverse: true }),
    redis.zRange(aKey, 0, 9, { by: "rank", reverse: true }),
    redis.zCard(dKey),
  ]);

  const daily: LeaderboardRow[] = dailyRaw.map((entry, idx) => ({
    rank: idx + 1,
    username: entry.member,
    score: Math.round(entry.score),
    isCurrentUser: entry.member.toLowerCase() === currentUsername.toLowerCase(),
  }));

  const allTime: LeaderboardRow[] = allTimeRaw.map((entry, idx) => ({
    rank: idx + 1,
    username: entry.member,
    score: Math.round(entry.score),
    isCurrentUser: entry.member.toLowerCase() === currentUsername.toLowerCase(),
  }));

  let userDailyRank: number | null = null;
  const inTop = daily.find((row) => row.isCurrentUser);
  if (inTop) {
    userDailyRank = inTop.rank;
  } else if (playersToday > 0) {
    try {
      const ascRank = await redis.zRank(dKey, currentUsername);
      if (typeof ascRank === "number") {
        userDailyRank = playersToday - ascRank;
      }
    } catch {
      userDailyRank = null;
    }
  }

  return {
    daily,
    allTime,
    playersToday,
    userDailyRank,
  };
}

export async function getPlayersTodayCount(dateKey: string): Promise<number> {
  return redis.zCard(dailyLeaderboardKey(dateKey));
}

export async function hasUserSharedOnPost(postId: string | undefined, userId: string): Promise<boolean> {
  if (!postId) return false;
  const val = await redis.get(shareGuardKey(postId, userId));
  return val !== undefined && val !== null;
}

export async function markUserSharedOnPost(
  postId: string | undefined,
  userId: string,
  commentId: string,
): Promise<void> {
  if (!postId) return;
  const key = shareGuardKey(postId, userId);
  await redis.set(key, commentId);
  await redis.expire(key, DAILY_LB_TTL_SECONDS);
}
