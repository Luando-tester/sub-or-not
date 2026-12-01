# Sub or Not? — Daily Signal Desk

**Sub or Not?** is a daily internet-culture detective game built natively for Reddit with **Devvit Web** (React 19, Tailwind CSS 4, Hono, and Redis).

Every day at 00:00 UTC, the Signal Desk intercepts **5 real, live headlines** from across the internet, strips out source identifiers, and challenges the community to trace each dispatch back to its true home based purely on voice, nuance, and culture.

---

## How to Play

1. **Open Today's Casefile** directly from the feed card.
2. **Read the Intercepted Dispatch:** Each of the 5 daily rounds presents one genuine live headline alongside **4 closely related communities** from the same topic desk (never random unrelated distractors).
3. **File Your Deduction:** Pick the community where the headline originated (tap/click or press keys `1`–`4`).
   - **Base points:** `+100 pts` for every cracked dispatch.
   - **Speed bonus:** Up to `+100 pts` for fast deductions within the 20-second meter (answering after 20 seconds still awards full base points so mobile and assistive-tech players are never locked out).
   - **Hot streak combo:** `+25 pts` per consecutive hit inside the same casefile.
4. **Compare With the Community:** After every guess, see the **live community solve rate** for that exact dispatch and jump straight to the real source post if it catches your curiosity.
5. **Post Your Case Report & Climb the Desk:** Finish all 5 dispatches to extend your **daily streak**, check your rank on the **Daily & All-Time Leaderboards**, and optionally click **"Post Case Report to Comments"** to share a spoiler-free dispatch grid in the thread and compare notes on the day's trickiest headline.

---

## Why It's Built for Daily Community Play

- **Shared Daily Challenge:** All players on the same UTC date investigate the exact same 5 live dispatches (deterministically seeded by date and cached in Redis), turning the comment thread into a shared daily watercooler.
- **Zero Static Quizzes or Mocked Headlines:** Every round is fetched live at runtime through the Devvit Reddit API (`reddit.getHotPosts`), strictly SFW-filtered, and sanitized to strip `r/` mentions, meta tags, and giveaway prefixes.
- **Tactile Editorial Identity:** Custom archival newsroom design with code-drawn SVG seals, rubber-stamp reveal animations, synthesized Web Audio desk clicks/chimes (with instant mute), full keyboard navigation, and mobile-first viewport sizing.

---

## Architecture

```text
sub-or-not/
├── devvit.json                     # App slug (sub-or-not), entrypoints, Redis + Reddit permissions, menu & install trigger
├── package.json                    # Devvit Web 0.15.3, React 19, Tailwind 4, Hono, Vitest
├── vite.config.ts                  # Unified client + server build via @devvit/start/vite
├── src/
│   ├── shared/
│   │   ├── types.ts                # Shared client/server contract types
│   │   ├── clusters.ts             # 7 curated SFW topic clusters (35 active communities)
│   │   └── gameLogic.ts            # Seeded PRNG, daily planner, SFW/leak sanitizer, scoring, streak & share formatter
│   ├── server/
│   │   ├── index.ts                # Hono server entrypoint via @hono/node-server + @devvit/web/server
│   │   ├── core/dailyPuzzle.ts     # Live Reddit API fetcher + Redis daily puzzle cache
│   │   ├── core/storage.ts         # Redis streaks, progress, daily/all-time leaderboards, community accuracy, share guard
│   │   └── routes/
│   │       ├── api.ts              # /api/overview, /api/game, /api/guess, /api/share
│   │       ├── menu.ts             # Moderator menu action to publish a daily Casefile post
│   │       └── triggers.ts         # onAppInstall trigger to publish initial Casefile post
│   └── client/
│       ├── splash.html / splash.tsx # Ultra-fast inline feed launch card
│       ├── game.html / game.tsx     # Full expanded detective desk UI
│       ├── components/              # Code-drawn SVG icons + Daily/All-Time LeaderboardPanel
│       ├── lib/sound.ts             # Pure Web Audio API tactile sound cues
│       └── styles.css               # Archival editorial paper & stamp styling
└── tests/
    └── gameEngine.test.ts          # Unit tests for deterministic planner, sanitizer, scoring & streaks
```

---

## Local Setup, Playtest & Private Upload

### Prerequisites
- **Node.js >= 22.12** (Node 24 recommended for latest Devvit CLI)
- A Reddit developer account logged in via Devvit CLI

### 1. Install, Type-Check & Test
```bash
npm install
npm run type-check
npm test
npm run build
```

### 2. Authenticate Devvit CLI
```bash
npm run login
```

### 3. Live Playtest on Reddit (Desktop + Mobile)
```bash
npm run dev
```
This runs `devvit playtest` against `r/sub_or_not_dev` (or override with `DEVVIT_SUBREDDIT=your_sub npm run dev`). Installing the app automatically creates today's Casefile post via `onAppInstall`, and moderators can create additional posts anytime from the subreddit menu (**Publish Daily Casefile (Sub or Not?)**).

### 4. Private Upload (DO NOT Publish)
```bash
npm run deploy
```
> **Important after EVERY upload:** Open `https://developers.reddit.com/apps/sub-or-not`, go to **My Installations**, and click **Update** on your test subreddit so it runs the newly uploaded version. Keep the app **private** (do not run `devvit publish`).
