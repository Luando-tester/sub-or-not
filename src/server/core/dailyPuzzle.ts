import { reddit, redis } from "@devvit/web/server";
import type { StoredDailyPuzzle, StoredRound } from "../../shared/types";
import { ROUNDS_PER_DAY, TOPIC_CLUSTERS } from "../../shared/clusters";
import {
  createSeededRng,
  getCasefileNumber,
  getUtcDateKey,
  hashStringToSeed,
  planDailyRoundSlots,
  sanitizeAndValidateTitle,
  seededShuffle,
} from "../../shared/gameLogic";

const PUZZLE_TTL_SECONDS = 7 * 24 * 60 * 60;

type RawRedditPostLike = {
  id: string;
  title: string;
  permalink: string;
  score: number;
  authorName?: string;
  nsfw?: boolean;
  spoiler?: boolean;
  stickied?: boolean;
  removed?: boolean;
  createdAt?: Date;
};

function puzzleRedisKey(dateKey: string): string {
  return `daily:puzzle:v1:${dateKey}`;
}

/**
 * Pick one clean, SFW, non-leaking real Reddit post from `subredditName`
 * deterministically using the daily RNG.
 */
async function fetchCleanPostFromSubreddit(
  subredditName: string,
  allChoices: readonly string[],
  usedPostIds: Set<string>,
  rng: () => number,
): Promise<{
  postId: string;
  sanitizedTitle: string;
  permalink: string;
  upvotes: number;
  author: string;
  createdUtc: number;
} | null> {
  try {
    const posts = await reddit
      .getHotPosts({
        subredditName,
        limit: 25,
      })
      .all();

    const candidates: Array<{
      postId: string;
      sanitizedTitle: string;
      permalink: string;
      upvotes: number;
      author: string;
      createdUtc: number;
    }> = [];

    for (const raw of posts) {
      const post: RawRedditPostLike = raw;
      if (!post || !post.id || usedPostIds.has(post.id)) continue;
      if (post.nsfw || post.spoiler || post.stickied || post.removed) continue;

      const sanitized = sanitizeAndValidateTitle(post.title, subredditName, allChoices);
      if (!sanitized) continue;

      const permalink = post.permalink.startsWith("http")
        ? post.permalink
        : `https://www.reddit.com${post.permalink.startsWith("/") ? "" : "/"}${post.permalink}`;

      candidates.push({
        postId: post.id,
        sanitizedTitle: sanitized,
        permalink,
        upvotes: typeof post.score === "number" ? post.score : 0,
        author: post.authorName ?? "redditor",
        createdUtc: post.createdAt ? Math.floor(post.createdAt.getTime() / 1000) : Math.floor(Date.now() / 1000),
      });
    }

    if (candidates.length === 0) {
      return null;
    }

    // Prefer top-half engaging posts, picked deterministically from the daily RNG
    const topSlice = candidates.slice(0, Math.min(8, candidates.length));
    const chosen = topSlice[Math.floor(rng() * topSlice.length)] ?? topSlice[0];
    return chosen ?? null;
  } catch (err) {
    console.error(`[sub-or-not] Failed fetching hot posts from r/${subredditName}:`, err);
    return null;
  }
}

/**
 * Load today's 5-round daily casefile from Redis, or generate it live from the
 * Reddit API on first access of the UTC day and cache it so all players receive
 * the exact same 5 real dispatches.
 */
export async function getOrCreateDailyPuzzle(dateKey: string = getUtcDateKey()): Promise<StoredDailyPuzzle> {
  const cacheKey = puzzleRedisKey(dateKey);
  const cached = await redis.get(cacheKey);
  if (cached) {
    try {
      const parsed: StoredDailyPuzzle = JSON.parse(cached);
      if (parsed && Array.isArray(parsed.rounds) && parsed.rounds.length === ROUNDS_PER_DAY) {
        return parsed;
      }
    } catch {
      // Cache corrupted — regenerate below
    }
  }

  const rng = createSeededRng(hashStringToSeed(`sub-or-not:fetch:${dateKey}`));
  const slots = planDailyRoundSlots(dateKey);
  const usedPostIds = new Set<string>();
  const rounds: StoredRound[] = [];

  for (const slot of slots) {
    let resolvedRound: StoredRound | null = null;

    // Try the primary target community first, then rotate through other real communities
    // in the same topic cluster if the primary community has no qualifying SFW title right now.
    const tryTargets: Array<{ target: string; choices: readonly [string, string, string, string] }> = [
      { target: slot.targetSubreddit, choices: slot.shuffledChoices },
    ];

    for (const alt of slot.cluster.subreddits) {
      if (alt.toLowerCase() === slot.targetSubreddit.toLowerCase()) continue;
      const otherSubs = slot.cluster.subreddits.filter((s) => s.toLowerCase() !== alt.toLowerCase());
      const distractors = seededShuffle(otherSubs, rng).slice(0, 3);
      if (distractors.length === 3) {
        const shuffled = seededShuffle([alt, ...distractors], rng);
        const tuple: [string, string, string, string] = [
          shuffled[0] ?? alt,
          shuffled[1] ?? distractors[0] ?? "science",
          shuffled[2] ?? distractors[1] ?? "space",
          shuffled[3] ?? distractors[2] ?? "biology",
        ];
        tryTargets.push({ target: alt, choices: tuple });
      }
    }

    for (const attempt of tryTargets) {
      const cleanPost = await fetchCleanPostFromSubreddit(
        attempt.target,
        attempt.choices,
        usedPostIds,
        rng,
      );
      if (cleanPost) {
        usedPostIds.add(cleanPost.postId);
        resolvedRound = {
          index: slot.index,
          caseCode: slot.caseCode,
          clusterId: slot.cluster.id,
          clusterLabel: slot.cluster.label,
          sanitizedTitle: cleanPost.sanitizedTitle,
          choices: attempt.choices,
          correctSubreddit: attempt.target,
          postId: cleanPost.postId,
          permalink: cleanPost.permalink,
          upvotes: cleanPost.upvotes,
          author: cleanPost.author,
          createdUtc: cleanPost.createdUtc,
        };
        break;
      }
    }

    // Last-resort real-API scan across unused clusters if an entire cluster was unreachable
    if (!resolvedRound) {
      for (const backupCluster of TOPIC_CLUSTERS) {
        if (backupCluster.id === slot.cluster.id) continue;
        const backupSubs = seededShuffle(backupCluster.subreddits, rng);
        const target = backupSubs[0];
        const dist = backupSubs.slice(1, 4);
        if (!target || dist.length < 3) continue;
        const shuffled = seededShuffle([target, ...dist], rng);
        const tuple: [string, string, string, string] = [
          shuffled[0] ?? target,
          shuffled[1] ?? dist[0] ?? "science",
          shuffled[2] ?? dist[1] ?? "space",
          shuffled[3] ?? dist[2] ?? "biology",
        ];
        const cleanPost = await fetchCleanPostFromSubreddit(target, tuple, usedPostIds, rng);
        if (cleanPost) {
          usedPostIds.add(cleanPost.postId);
          resolvedRound = {
            index: slot.index,
            caseCode: slot.caseCode,
            clusterId: backupCluster.id,
            clusterLabel: backupCluster.label,
            sanitizedTitle: cleanPost.sanitizedTitle,
            choices: tuple,
            correctSubreddit: target,
            postId: cleanPost.postId,
            permalink: cleanPost.permalink,
            upvotes: cleanPost.upvotes,
            author: cleanPost.author,
            createdUtc: cleanPost.createdUtc,
          };
          break;
        }
      }
    }

    if (resolvedRound) {
      rounds.push(resolvedRound);
    }
  }

  if (rounds.length < ROUNDS_PER_DAY) {
    throw new Error(
      `Unable to assemble ${ROUNDS_PER_DAY} live SFW dispatches from Reddit API (got ${rounds.length}). Please retry shortly.`,
    );
  }

  const puzzle: StoredDailyPuzzle = {
    dateKey,
    casefileNumber: getCasefileNumber(dateKey),
    generatedAt: new Date().toISOString(),
    rounds,
  };

  await redis.set(cacheKey, JSON.stringify(puzzle));
  await redis.expire(cacheKey, PUZZLE_TTL_SECONDS);
  return puzzle;
}
