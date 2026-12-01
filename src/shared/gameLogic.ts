import type { RoundOutcome, TopicCluster } from "./types";
import { CHOICES_PER_ROUND, ROUNDS_PER_DAY, TOPIC_CLUSTERS } from "./clusters";

export const SPEED_WINDOW_MS = 20_000;
export const BASE_CORRECT_POINTS = 100;
export const MAX_SPEED_BONUS = 100;
export const COMBO_STEP_POINTS = 25;

/** Epoch date for human-readable sequential Casefile numbering (Day #1 = 2026-11-01 UTC). */
const CASEFILE_EPOCH_MS = Date.UTC(2026, 10, 1);

/** Format a Date as YYYY-MM-DD in UTC. */
export function getUtcDateKey(date: Date = new Date()): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** Return yesterday's YYYY-MM-DD UTC date key for streak continuity checks. */
export function getPreviousUtcDateKey(dateKey: string): string {
  const parts = dateKey.split("-").map((v) => Number(v));
  const year = parts[0] ?? 2026;
  const month = parts[1] ?? 1;
  const day = parts[2] ?? 1;
  const dt = new Date(Date.UTC(year, month - 1, day));
  dt.setUTCDate(dt.getUTCDate() - 1);
  return getUtcDateKey(dt);
}

/** Sequential daily casefile number starting at #1 on 2026-11-01. */
export function getCasefileNumber(dateKey: string): number {
  const parts = dateKey.split("-").map((v) => Number(v));
  const year = parts[0] ?? 2026;
  const month = parts[1] ?? 1;
  const day = parts[2] ?? 1;
  const currentMs = Date.UTC(year, month - 1, day);
  const diffDays = Math.floor((currentMs - CASEFILE_EPOCH_MS) / 86_400_000);
  return Math.max(1, diffDays + 1);
}

/** Hash a string deterministically to a 32-bit unsigned integer (FNV-1a). */
export function hashStringToSeed(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Deterministic PRNG (Mulberry32). */
export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic Fisher-Yates shuffle returning a new array. */
export function seededShuffle<T>(items: readonly T[], rng: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i];
    const swap = copy[j];
    if (tmp !== undefined && swap !== undefined) {
      copy[i] = swap;
      copy[j] = tmp;
    }
  }
  return copy;
}

export type PlannedRoundSlot = {
  index: number;
  caseCode: string;
  cluster: TopicCluster;
  targetSubreddit: string;
  distractors: readonly [string, string, string];
  shuffledChoices: readonly [string, string, string, string];
  fallbackSubreddits: readonly string[];
};

/**
 * Deterministically plan today's 5 round slots from the UTC date key.
 * Picks 5 distinct topic clusters, 1 target community per cluster, and 3 plausible
 * distractors from the exact same cluster.
 */
export function planDailyRoundSlots(dateKey: string): readonly PlannedRoundSlot[] {
  const rng = createSeededRng(hashStringToSeed(`sub-or-not:v1:${dateKey}`));
  const shuffledClusters = seededShuffle(TOPIC_CLUSTERS, rng);
  const selectedClusters = shuffledClusters.slice(0, ROUNDS_PER_DAY);

  return selectedClusters.map((cluster, index) => {
    const shuffledSubs = seededShuffle(cluster.subreddits, rng);
    const target = shuffledSubs[0] ?? cluster.subreddits[0] ?? "science";
    const others = shuffledSubs.filter((s) => s.toLowerCase() !== target.toLowerCase());
    const distractors: [string, string, string] = [
      others[0] ?? "space",
      others[1] ?? "biology",
      others[2] ?? "Futurology",
    ];
    const choices = seededShuffle([target, ...distractors], rng);
    const tupleChoices: [string, string, string, string] = [
      choices[0] ?? target,
      choices[1] ?? distractors[0],
      choices[2] ?? distractors[1],
      choices[3] ?? distractors[2],
    ];
    const caseLetter = String.fromCharCode(65 + index);
    return {
      index,
      caseCode: `DISPATCH ${caseLetter}`,
      cluster,
      targetSubreddit: target,
      distractors,
      shuffledChoices: tupleChoices,
      fallbackSubreddits: others.slice(3),
    };
  });
}

const NSFW_OR_MOD_PATTERNS: readonly RegExp[] = [
  /\bnsfw\b/i,
  /\bnsfl\b/i,
  /\bporn\b/i,
  /\bonlyfans\b/i,
  /\bsexual\b/i,
  /\bsuicid(e|al)\b/i,
  /\bself[- ]?harm\b/i,
  /\brule\s*\d+\b/i,
  /\bmod(erator)?\s+(announcement|update|post|note)\b/i,
  /\bmegathread\b/i,
  /\bweekly\s+(discussion|thread|recap)\b/i,
  /\bdaily\s+(discussion|thread|megathread)\b/i,
  /\bsub(reddit)?\s+rules\b/i,
];

const GIVEAWAY_PREFIX_PATTERN =
  /^\s*(\[[^\]]{1,24}\]\s*|\((meta|oc|psa|mod|discussion)\)\s*|(til|tifu|aita|aitah|eli5|ysk|lpt|cmv|dae|iama|ama)\b[:\s,-]*)/i;

/**
 * Strip subreddit mentions, leaked community names, and HTML entities from a Reddit post title.
 * Returns null if the title fails SFW / quality checks or would give away the answer.
 */
export function sanitizeAndValidateTitle(
  rawTitle: string,
  targetSubreddit: string,
  allChoices: readonly string[],
): string | null {
  if (!rawTitle || typeof rawTitle !== "string") {
    return null;
  }

  let title = rawTitle
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, " ")
    .trim();

  // Reject NSFW, mod announcements, or megathreads
  for (const pattern of NSFW_OR_MOD_PATTERNS) {
    if (pattern.test(title)) {
      return null;
    }
  }

  // Strip explicit r/subreddit mentions (e.g., "from r/Cooking" or "/r/DIY")
  title = title
    .replace(/(?:^|\s)\/?r\/[a-zA-Z0-9_]+/g, " ")
    .replace(GIVEAWAY_PREFIX_PATTERN, "")
    .replace(/\s+/g, " ")
    .trim();

  // Strip dangling punctuation left after stripping
  title = title.replace(/^[-:|,.;]+\s*/, "").trim();

  // Reject if target subreddit or any choice name appears verbatim as a giveaway
  const normalizedTitle = title.toLowerCase().replace(/[^a-z0-9]/g, "");
  const normalizedTarget = targetSubreddit.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (normalizedTarget.length >= 4 && normalizedTitle.includes(normalizedTarget)) {
    return null;
  }

  // Also ensure the title doesn't explicitly say "this sub" or "this subreddit"
  if (/\bthis\s+sub(reddit)?\b/i.test(title) || /\breddit\b/i.test(title)) {
    return null;
  }

  // Enforce clean, readable length bounds for both desktop and mobile viewports
  if (title.length < 24 || title.length > 185) {
    return null;
  }

  // Ensure choices tuple is well-formed (4 distinct choices)
  const uniqueChoices = new Set(allChoices.map((c) => c.toLowerCase()));
  if (uniqueChoices.size !== CHOICES_PER_ROUND) {
    return null;
  }

  return title;
}

export type ScoreCalculation = {
  basePoints: number;
  speedBonus: number;
  comboBonus: number;
  roundScore: number;
};

/**
 * Compute points for a single round.
 * Answering within SPEED_WINDOW_MS awards a linear speed bonus up to +100.
 * Answering after SPEED_WINDOW_MS still earns full base points (100) so mobile
 * and accessibility users are never locked out.
 */
export function calculateRoundScore(
  isCorrect: boolean,
  elapsedMs: number,
  priorConsecutiveCorrect: number,
): ScoreCalculation {
  if (!isCorrect) {
    return {
      basePoints: 0,
      speedBonus: 0,
      comboBonus: 0,
      roundScore: 0,
    };
  }

  const clampedMs = Math.max(0, Math.min(SPEED_WINDOW_MS, Math.round(elapsedMs)));
  const speedRatio = 1 - clampedMs / SPEED_WINDOW_MS;
  const speedBonus = Math.round(MAX_SPEED_BONUS * speedRatio);
  const comboBonus = priorConsecutiveCorrect >= 1 ? priorConsecutiveCorrect * COMBO_STEP_POINTS : 0;

  return {
    basePoints: BASE_CORRECT_POINTS,
    speedBonus,
    comboBonus,
    roundScore: BASE_CORRECT_POINTS + speedBonus + comboBonus,
  };
}

/** Sum the points actually earned across answered rounds.
 * The header/summary must show this local sum — never a server-echoed total —
 * so the displayed score can never disagree with the round scores on screen. */
export function sumOutcomeScores(outcomes: readonly RoundOutcome[]): number {
  return outcomes.reduce((sum, outcome) => sum + outcome.roundScore, 0);
}

/** Compute next streak value when a player finishes today's casefile. */
export function computeUpdatedStreak(
  currentStreak: number,
  bestStreak: number,
  lastPlayedDate: string | null,
  todayKey: string,
): { currentStreak: number; bestStreak: number } {
  if (lastPlayedDate === todayKey) {
    return { currentStreak, bestStreak };
  }
  const yesterdayKey = getPreviousUtcDateKey(todayKey);
  const nextStreak = lastPlayedDate === yesterdayKey ? currentStreak + 1 : 1;
  return {
    currentStreak: nextStreak,
    bestStreak: Math.max(bestStreak, nextStreak),
  };
}

/** Determine detective rank badge from daily score. */
export function getDetectiveRankTitle(correctCount: number, totalScore: number): string {
  if (correctCount === 5 && totalScore >= 950) return "Chief Archivist";
  if (correctCount === 5) return "Senior Investigator";
  if (correctCount === 4) return "Lead Desk Analyst";
  if (correctCount === 3) return "Field Correspondent";
  if (correctCount >= 1) return "Junior Scout";
  return "Cold-Case Rookie";
}

/**
 * Format a spoiler-free, community-friendly case report comment for sharing.
 * Avoids revealing any answers so other players in the thread can play fairly.
 */
export function formatShareComment(params: {
  casefileNumber: number;
  dateKey: string;
  outcomes: readonly RoundOutcome[];
  totalScore: number;
  correctCount: number;
  currentStreak: number;
  attributedUsername?: string;
}): string {
  const {
    casefileNumber,
    dateKey,
    outcomes,
    totalScore,
    correctCount,
    currentStreak,
    attributedUsername,
  } = params;

  const grid = outcomes
    .map((o) => {
      if (!o.isCorrect) return "⬜";
      return o.speedBonus >= 60 ? "🟩" : "🟨";
    })
    .join("");

  const rankTitle = getDetectiveRankTitle(correctCount, totalScore);
  const trickiest = [...outcomes].sort((a, b) => a.communityAccuracyPct - b.communityAccuracyPct)[0];
  const trickiestNote =
    trickiest && trickiest.communityAttempts >= 2
      ? ` | Trickiest dispatch: #${trickiest.index + 1} (${trickiest.communityAccuracyPct}% solved)`
      : "";

  const lines = [
    `**Sub or Not? — Casefile #${casefileNumber}** (${dateKey})`,
    `${grid} **${correctCount}/${ROUNDS_PER_DAY}** — **${totalScore.toLocaleString("en-US")} pts** (${rankTitle})`,
    `Streak: **${currentStreak} day${currentStreak === 1 ? "" : "s"}**${trickiestNote}`,
  ];

  if (attributedUsername) {
    lines.push(`*Case report filed by u/${attributedUsername}*`);
  }

  lines.push("Which dispatch threw you off today?");
  return lines.join("\n");
}
