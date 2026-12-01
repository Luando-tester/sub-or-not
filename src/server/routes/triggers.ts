import { Hono } from "hono";
import { context, reddit } from "@devvit/web/server";
import { getCasefileNumber, getUtcDateKey } from "../../shared/gameLogic";

export const triggers = new Hono();

/**
 * Auto-create the first interactive Sub or Not? post when the app is installed
 * into a subreddit (including during playtest).
 */
triggers.post("/on-app-install", async (c) => {
  const subredditName = context.subredditName;
  if (!subredditName) {
    return c.json({ status: "skipped", reason: "no subreddit context" });
  }

  const dateKey = getUtcDateKey();
  const caseNum = getCasefileNumber(dateKey);

  try {
    const post = await reddit.submitCustomPost({
      subredditName,
      title: `Sub or Not? — Daily Casefile #${caseNum} (${dateKey})`,
    });
    console.log(`[sub-or-not] Created install post ${post.id} in r/${subredditName}`);
    return c.json({ status: "ok", postId: post.id });
  } catch (err) {
    console.error("[sub-or-not] on-app-install post creation failed:", err);
    return c.json({ status: "error" });
  }
});
