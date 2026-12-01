import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { requestExpandedMode } from "@devvit/web/client";
import type { DailyOverviewResponse } from "../shared/types";
import { FlameIcon, SignalSealEmblem } from "./components/DeskIcons";
import "./styles.css";

function SplashApp(): React.ReactElement {
  const [overview, setOverview] = useState<DailyOverviewResponse | null>(null);
  const [opening, setOpening] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/overview")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: DailyOverviewResponse | null) => {
        if (active && data) {
          setOverview(data);
        }
      })
      .catch(() => {
        // Keep fast offline-tolerant splash state
      });
    return () => {
      active = false;
    };
  }, []);

  const handleOpenGame = (event: React.MouseEvent<HTMLButtonElement>): void => {
    setOpening(true);
    try {
      requestExpandedMode(event.nativeEvent, "game");
    } catch (err) {
      console.error("Failed to open expanded mode:", err);
      setOpening(false);
    }
  };

  const caseLabel = overview
    ? `CASEFILE #${overview.casefileNumber} · ${overview.dateKey}`
    : "DAILY CASEFILE · 5 LIVE DISPATCHES";

  const ctaText = overview?.completedToday
    ? `View Today's Report (${overview.todayScore ?? 0} pts)`
    : opening
      ? "Opening Desk..."
      : "Open Today's Casefile";

  return (
    <main className="paper-grid h-full w-full flex items-center justify-center p-3 sm:p-4 overflow-hidden">
      <section
        className="desk-card w-full max-w-[460px] rounded-lg px-4 py-3.5 sm:px-5 sm:py-4 flex flex-col gap-3"
        aria-label="Sub or Not daily game launch card"
      >
        {/* Top Press Header */}
        <div className="flex items-center justify-between gap-2 border-b border-[#D8CFC0] pb-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <SignalSealEmblem size={38} />
            <div className="min-w-0">
              <div className="font-mono-desk text-[10px] tracking-[0.14em] uppercase text-[#C44229] font-bold truncate">
                {caseLabel}
              </div>
              <h1 className="font-editorial text-xl sm:text-2xl font-bold leading-tight text-[#181613]">
                Sub or Not?
              </h1>
            </div>
          </div>

          {overview && overview.stats.currentStreak > 0 && (
            <div
              className="flex items-center gap-1 px-2 py-1 rounded bg-[#F5F0E6] border border-[#181613] font-mono-desk text-[11px] font-bold shrink-0"
              title="Current daily streak"
            >
              <FlameIcon size={13} />
              <span>{overview.stats.currentStreak}d</span>
            </div>
          )}
        </div>

        {/* Crisp Editorial Premise */}
        <p className="font-editorial text-sm sm:text-[15px] leading-snug text-[#2D2924]">
          Five real headlines intercepted from across the internet today. Read the voice, spot the
          culture, and trace each dispatch back to its home community.
        </p>

        {/* Live Community Pulse Strip */}
        <div className="grid grid-cols-3 gap-2 font-mono-desk text-[11px]">
          <div className="rounded bg-[#F5F0E6] border border-[#D8CFC0] px-2 py-1.5 text-center">
            <div className="font-bold text-[#181613]">5 ROUNDS</div>
            <div className="text-[10px] text-[#5C554B]">Fresh Daily</div>
          </div>
          <div className="rounded bg-[#F5F0E6] border border-[#D8CFC0] px-2 py-1.5 text-center">
            <div className="font-bold text-[#181613]">
              {overview ? overview.playersToday : "—"}
            </div>
            <div className="text-[10px] text-[#5C554B]">On the Desk</div>
          </div>
          <div className="rounded bg-[#F5F0E6] border border-[#D8CFC0] px-2 py-1.5 text-center">
            <div className="font-bold text-[#1F6B48]">
              {overview?.completedToday ? `${overview.todayCorrect}/5` : "LIVE"}
            </div>
            <div className="text-[10px] text-[#5C554B]">
              {overview?.completedToday ? "Solved" : "Real Posts"}
            </div>
          </div>
        </div>

        {/* Primary CTA */}
        <button
          type="button"
          onClick={handleOpenGame}
          disabled={opening}
          className="desk-btn w-full rounded-md bg-[#C44229] hover:bg-[#AE3720] text-[#FCF9F2] font-bold text-sm sm:text-[15px] py-2.5 px-4 tracking-wide cursor-pointer disabled:opacity-70"
        >
          {ctaText} →
        </button>
      </section>
    </main>
  );
}

const rootEl = document.getElementById("root");
if (rootEl) {
  createRoot(rootEl).render(<SplashApp />);
}
