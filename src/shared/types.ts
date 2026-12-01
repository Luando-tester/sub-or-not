export type TopicCluster = {
  id: string;
  label: string;
  subreddits: readonly string[];
};

/** Full server-only round record stored in Redis (never leaked directly to client before answering). */
export type StoredRound = {
  index: number;
  caseCode: string;
  clusterId: string;
  clusterLabel: string;
  sanitizedTitle: string;
  choices: readonly [string, string, string, string];
  correctSubreddit: string;
  postId: string;
  permalink: string;
  upvotes: number;
  author: string;
  createdUtc: number;
};

export type StoredDailyPuzzle = {
  dateKey: string;
  casefileNumber: number;
  generatedAt: string;
  rounds: readonly StoredRound[];
};

/** Safe client-facing round view — answer/link are only populated once the player submits a guess. */
export type PublicRound = {
  index: number;
  caseCode: string;
  clusterLabel: string;
  sanitizedTitle: string;
  choices: readonly [string, string, string, string];
};

export type RoundOutcome = {
  index: number;
  chosenSubreddit: string;
  correctSubreddit: string;
  isCorrect: boolean;
  elapsedMs: number;
  basePoints: number;
  speedBonus: number;
  comboBonus: number;
  roundScore: number;
  permalink: string;
  upvotes: number;
  communityAccuracyPct: number;
  communityAttempts: number;
};

export type PlayerStats = {
  username: string;
  currentStreak: number;
  bestStreak: number;
  gamesPlayed: number;
  totalScore: number;
  lastPlayedDate: string | null;
};

export type LeaderboardRow = {
  rank: number;
  username: string;
  score: number;
  isCurrentUser: boolean;
};

export type DailyOverviewResponse = {
  dateKey: string;
  casefileNumber: number;
  playersToday: number;
  username: string;
  completedToday: boolean;
  todayScore: number | null;
  todayCorrect: number | null;
  stats: PlayerStats;
};

export type GameStateResponse = {
  dateKey: string;
  casefileNumber: number;
  username: string;
  rounds: readonly PublicRound[];
  outcomes: readonly RoundOutcome[];
  completed: boolean;
  totalScore: number;
  correctCount: number;
  hasSharedToday: boolean;
  playersToday: number;
  stats: PlayerStats;
  dailyLeaderboard: readonly LeaderboardRow[];
  allTimeLeaderboard: readonly LeaderboardRow[];
  userDailyRank: number | null;
};

export type GuessRequest = {
  roundIndex: number;
  choice: string;
  elapsedMs: number;
};

export type GuessResponse = {
  outcome: RoundOutcome;
  completed: boolean;
  totalScore: number;
  correctCount: number;
  stats: PlayerStats;
  dailyLeaderboard: readonly LeaderboardRow[];
  allTimeLeaderboard: readonly LeaderboardRow[];
  userDailyRank: number | null;
};

export type ShareScoreResponse = {
  ok: boolean;
  alreadyShared: boolean;
  postedAsUser: boolean;
  commentId: string | null;
  shareText: string;
  message: string;
};
