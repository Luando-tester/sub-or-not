import { describe, expect, it } from "vitest";
import {
  calculateRoundScore,
  computeUpdatedStreak,
  formatShareComment,
  getCasefileNumber,
  getPreviousUtcDateKey,
  planDailyRoundSlots,
  sanitizeAndValidateTitle,
  sumOutcomeScores,
} from "../src/shared/gameLogic";
import { ROUNDS_PER_DAY } from "../src/shared/clusters";

describe("Daily deterministic slot planner", () => {
  it("produces identical 5-round plans for the same UTC date and distinct plans across dates", () => {
    const a = planDailyRoundSlots("2026-12-01");
    const b = planDailyRoundSlots("2026-12-01");
    const nextDay = planDailyRoundSlots("2026-12-02");

    expect(a).toEqual(b);
    expect(a).toHaveLength(ROUNDS_PER_DAY);
    expect(a.map((s) => s.targetSubreddit)).not.toEqual(nextDay.map((s) => s.targetSubreddit));

    // All 5 clusters are unique and every round has 4 unique choices from the same cluster
    const clusterIds = new Set(a.map((s) => s.cluster.id));
    expect(clusterIds.size).toBe(ROUNDS_PER_DAY);

    for (const slot of a) {
      const uniqueChoices = new Set(slot.shuffledChoices.map((c) => c.toLowerCase()));
      expect(uniqueChoices.size).toBe(4);
      expect(uniqueChoices.has(slot.targetSubreddit.toLowerCase())).toBe(true);
      for (const ch of slot.shuffledChoices) {
        expect(slot.cluster.subreddits).toContain(ch);
      }
    }
  });
});

describe("Title sanitizer & SFW filter", () => {
  const choices = ["Cooking", "DIY", "BuyItForLife", "Frugal"] as const;

  it("strips explicit r/subreddit mentions and HTML entities while keeping valid headlines", () => {
    const out = sanitizeAndValidateTitle(
      "My grandmother&apos;s cast iron skillet from r/BuyItForLife still cooks eggs cleanly after 60 years",
      "Cooking",
      choices,
    );
    expect(out).not.toBeNull();
    expect(out).not.toContain("r/");
    expect(out).not.toContain("&apos;");
    expect(out).toContain("grandmother's");
  });

  it("rejects NSFW, mod megathreads, or titles leaking the target community name", () => {
    expect(
      sanitizeAndValidateTitle("NSFW photo of my kitchen remodel accident today", "DIY", choices),
    ).toBeNull();
    expect(
      sanitizeAndValidateTitle("Weekly Discussion Megathread — share your recipes here!", "Cooking", choices),
    ).toBeNull();
    expect(
      sanitizeAndValidateTitle("My favorite Cooking technique for caramelizing onions quickly", "Cooking", choices),
    ).toBeNull();
    expect(
      sanitizeAndValidateTitle("Too short title", "Cooking", choices),
    ).toBeNull();
  });
});

describe("Scoring & streak logic", () => {
  it("awards base + speed + consecutive combo bonuses accurately", () => {
    const fastFirst = calculateRoundScore(true, 0, 0);
    expect(fastFirst).toEqual({
      basePoints: 100,
      speedBonus: 100,
      comboBonus: 0,
      roundScore: 200,
    });

    const slowCombo = calculateRoundScore(true, 35_000, 2);
    expect(slowCombo).toEqual({
      basePoints: 100,
      speedBonus: 0,
      comboBonus: 50,
      roundScore: 150,
    });

    const miss = calculateRoundScore(false, 1200, 3);
    expect(miss.roundScore).toBe(0);
  });

  it("increments streak on consecutive UTC days and resets after a gap", () => {
    expect(getPreviousUtcDateKey("2026-12-01")).toBe("2026-11-30");
    expect(getCasefileNumber("2026-11-01")).toBe(1);

    const continued = computeUpdatedStreak(4, 6, "2026-12-01", "2026-12-02");
    expect(continued).toEqual({ currentStreak: 5, bestStreak: 6 });

    const broken = computeUpdatedStreak(4, 6, "2026-11-29", "2026-12-02");
    expect(broken).toEqual({ currentStreak: 1, bestStreak: 6 });

    const sameDay = computeUpdatedStreak(5, 6, "2026-12-02", "2026-12-02");
    expect(sameDay).toEqual({ currentStreak: 5, bestStreak: 6 });
  });

  it("formats a spoiler-free share comment without leaking subreddit answers", () => {
    const text = formatShareComment({
      casefileNumber: 31,
      dateKey: "2026-12-01",
      outcomes: [
        {
          index: 0,
          chosenSubreddit: "Cooking",
          correctSubreddit: "Cooking",
          isCorrect: true,
          elapsedMs: 4000,
          basePoints: 100,
          speedBonus: 80,
          comboBonus: 0,
          roundScore: 180,
          permalink: "https://www.reddit.com/r/Cooking/comments/abc",
          upvotes: 1200,
          communityAccuracyPct: 42,
          communityAttempts: 12,
        },
      ],
      totalScore: 180,
      correctCount: 1,
      currentStreak: 3,
    });

    expect(text).toContain("Casefile #31");
    expect(text).toContain("🟩");
    expect(text).toContain("42% solved");
    expect(text).not.toContain("Cooking");
  });
});

describe("Header score derived from answered rounds", () => {
  const outcome = (index: number, roundScore: number) => ({
    index,
    chosenSubreddit: "space",
    correctSubreddit: "space",
    isCorrect: true,
    elapsedMs: 4000,
    basePoints: 100,
    speedBonus: 0,
    comboBonus: 0,
    roundScore,
    permalink: "https://www.reddit.com/r/space/comments/abc",
    upvotes: 10,
    communityAccuracyPct: 50,
    communityAttempts: 2,
  });

  it("is 0 with no answered rounds", () => {
    expect(sumOutcomeScores([])).toBe(0);
  });

  it("sums round scores so the header can never disagree with the round scores on screen", () => {
    expect(sumOutcomeScores([outcome(0, 132), outcome(1, 211), outcome(2, 230)])).toBe(573);
    expect(sumOutcomeScores([outcome(0, 132), outcome(1, 211), outcome(2, 230), outcome(3, 261), outcome(4, 286)])).toBe(1120);
  });

  it("counts a wrong answer as 0 points", () => {
    expect(sumOutcomeScores([outcome(0, 132), { ...outcome(1, 0), isCorrect: false }])).toBe(132);
  });
});
