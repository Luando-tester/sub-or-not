import type { TopicCluster } from "./types";

/**
 * Curated SFW, high-signal, natural-headline communities grouped by cultural tone
 * and overlapping subject matter.
 *
 * Distractors are ALWAYS drawn from the same cluster so every dispatch requires
 * reading nuance, voice, and context — never random unrelated filler and never
 * trivial acronym giveaways (like TIL / AITA / TIFU).
 */
export const TOPIC_CLUSTERS: readonly TopicCluster[] = [
  {
    id: "science-wonder",
    label: "Science & Discovery",
    subreddits: ["science", "space", "Futurology", "biology", "Paleontology"],
  },
  {
    id: "everyday-quirks",
    label: "Everyday Curiosities",
    subreddits: [
      "mildlyinteresting",
      "mildlyinfuriating",
      "Showerthoughts",
      "OddlySatisfying",
      "Damnthatsinteresting",
    ],
  },
  {
    id: "craft-living",
    label: "Home, Food & Craft",
    subreddits: ["Cooking", "DIY", "BuyItForLife", "Frugal", "gardening"],
  },
  {
    id: "digital-work",
    label: "Tech & Modern Work",
    subreddits: [
      "programming",
      "sysadmin",
      "webdev",
      "talesfromtechsupport",
      "careeradvice",
    ],
  },
  {
    id: "human-stories",
    label: "Human Dispatches",
    subreddits: [
      "MaliciousCompliance",
      "CasualConversation",
      "MadeMeSmile",
      "TrueOffMyChest",
      "pettyrevenge",
    ],
  },
  {
    id: "headlines-debate",
    label: "Headlines & Takes",
    subreddits: [
      "nottheonion",
      "UpliftingNews",
      "unpopularopinion",
      "technology",
      "worldnews",
    ],
  },
  {
    id: "culture-hobbies",
    label: "Culture & Media",
    subreddits: ["movies", "books", "gaming", "boardgames", "Music"],
  },
];

export const ROUNDS_PER_DAY = 5;
export const CHOICES_PER_ROUND = 4;
