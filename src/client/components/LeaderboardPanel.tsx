import React, { useState } from "react";
import type { LeaderboardRow } from "../../shared/types";

type LeaderboardPanelProps = {
  daily: readonly LeaderboardRow[];
  allTime: readonly LeaderboardRow[];
  userDailyRank: number | null;
  playersToday: number;
  compact?: boolean;
};

export function LeaderboardPanel({
  daily,
  allTime,
  userDailyRank,
  playersToday,
  compact = false,
}: LeaderboardPanelProps): React.ReactElement {
  const [tab, setTab] = useState<"daily" | "allTime">("daily");
  const rows = tab === "daily" ? daily : allTime;

  return (
    <div className="desk-card-sm rounded-lg p-3 flex flex-col gap-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5" role="tablist" aria-label="Leaderboard view">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "daily"}
            onClick={() => setTab("daily")}
            className={`px-2.5 py-1 rounded text-xs font-mono-desk font-bold border transition cursor-pointer ${
              tab === "daily"
                ? "bg-[#181613] text-[#FCF9F2] border-[#181613]"
                : "bg-[#F5F0E6] text-[#5C554B] border-[#D8CFC0] hover:border-[#181613]"
            }`}
          >
            Today ({playersToday})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "allTime"}
            onClick={() => setTab("allTime")}
            className={`px-2.5 py-1 rounded text-xs font-mono-desk font-bold border transition cursor-pointer ${
              tab === "allTime"
                ? "bg-[#181613] text-[#FCF9F2] border-[#181613]"
                : "bg-[#F5F0E6] text-[#5C554B] border-[#D8CFC0] hover:border-[#181613]"
            }`}
          >
            All-Time
          </button>
        </div>

        {tab === "daily" && userDailyRank !== null && (
          <span className="font-mono-desk text-[11px] font-bold text-[#1F6B48]">
            Your Rank: #{userDailyRank}
          </span>
        )}
      </div>

      {rows.length === 0 ? (
        <p className="text-xs text-[#5C554B] py-3 text-center font-editorial italic">
          No case reports filed on today&apos;s desk yet. Be the first detective on the board.
        </p>
      ) : (
        <ol className={`flex flex-col gap-1 ${compact ? "max-h-44 overflow-y-auto pr-0.5" : ""}`}>
          {rows.map((row) => (
            <li
              key={`${tab}-${row.username}`}
              className={`flex items-center justify-between px-2.5 py-1.5 rounded text-xs font-mono-desk border ${
                row.isCurrentUser
                  ? "bg-[#EFE6D2] border-[#181613] font-bold text-[#181613]"
                  : "bg-[#F8F4EC] border-[#E4DDD0] text-[#2D2924]"
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`w-5 text-center font-bold ${
                    row.rank === 1
                      ? "text-[#B87D1E]"
                      : row.rank === 2
                        ? "text-[#5C554B]"
                        : row.rank === 3
                          ? "text-[#C44229]"
                          : "text-[#7A7165]"
                  }`}
                >
                  #{row.rank}
                </span>
                <span className="truncate">
                  u/{row.username}
                  {row.isCurrentUser ? " (you)" : ""}
                </span>
              </div>
              <span className="font-bold shrink-0 ml-2">{row.score.toLocaleString("en-US")}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
