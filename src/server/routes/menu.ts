import { Hono } from "hono";
import { context, reddit } from "@devvit/web/server";
import { getCasefileNumber, getUtcDateKey } from "../../shared/gameLogic";

export const menu = new Hono();

/**
 * Moderator menu action: publish a fresh daily Sub or Not? interactive post.
 * Always returns HTTP 200 so Devvit renders our custom showToast cleanly.
 */
menu.post("/post-create", async (c) => {
  const subredditName = context.subredditName;
  if (!subredditName) {
    return c.json({
      showToast: {
        text: "Could not determine current subreddit.",
        appearance: "neutral",
      },
    });
  }

  const dateKey = getUtcDateKey();
  const caseNum = getCasefileNumber(dateKey);

  try {
    const post = await reddit.submitCustomPost({
      subredditName,
      title: `Sub or Not? — Daily Casefile #${caseNum} (${dateKey})`,
    });

    return c.json({
      showToast: {
        text: `Casefile #${caseNum} published!`,
        appearance: "success",
      },
      navigateTo: post.url,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to publish post.";
    return c.json({
      showToast: {
        text: `Publish failed: ${msg}`,
        appearance: "neutral",
      },
    });
  }
});
