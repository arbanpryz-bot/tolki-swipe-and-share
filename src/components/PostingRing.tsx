import { useEffect, useState } from "react";

import { clearPosted, retryPost, usePosting } from "@/lib/posting";
import { cn } from "@/lib/utils";

const RADIUS = 23;
const LENGTH = 2 * Math.PI * RADIUS;

/** The small circle on the home feed that counts a background post from 0% to 100%. */
export function PostingRing() {
  const { status, percent } = usePosting();
  const [shown, setShown] = useState(0);

  // Count one step at a time so the number never jumps.
  useEffect(() => {
    if (status === "idle") {
      setShown(0);
      return;
    }
    if (shown >= percent) return;
    const timer = window.setTimeout(() => setShown((s) => Math.min(percent, s + 1)), 20);
    return () => window.clearTimeout(timer);
  }, [status, percent, shown]);

  const done = status === "posted" && shown >= 100;
  useEffect(() => {
    if (!done) return;
    const timer = window.setTimeout(clearPosted, 2000);
    return () => window.clearTimeout(timer);
  }, [done]);

  if (status === "idle") return null;
  const failed = status === "failed";
  const label = failed ? "Failed, tap to retry" : done ? "Posted ✓" : null;

  return (
    <button
      type="button"
      onClick={failed ? retryPost : undefined}
      disabled={!failed}
      data-testid="posting-ring"
      data-status={status}
      className="absolute left-3 top-16 z-20 flex items-center gap-2 text-left text-white drop-shadow-[0_1px_2px_black]"
    >
      <span className="relative grid h-14 w-14 shrink-0 place-items-center rounded-full bg-black/60">
        <svg viewBox="0 0 56 56" aria-hidden className="absolute inset-0 h-full w-full -rotate-90">
          <circle cx="28" cy="28" r={RADIUS} fill="none" strokeWidth="4" className="stroke-white/25" />
          <circle
            cx="28"
            cy="28"
            r={RADIUS}
            fill="none"
            strokeWidth="4"
            strokeLinecap="round"
            strokeDasharray={LENGTH}
            strokeDashoffset={LENGTH * (1 - (failed ? 1 : shown) / 100)}
            className={failed ? "stroke-destructive" : "stroke-white"}
          />
        </svg>
        <span className={cn("text-sm font-bold tabular-nums", failed && "text-destructive")}>
          {failed ? "!" : done ? "✓" : `${shown}%`}
        </span>
      </span>
      <span role="status" className={cn("text-sm font-semibold", label && "rounded-full bg-black/60 px-3 py-1")}>
        {label ?? <span className="sr-only">Posting your video</span>}
      </span>
    </button>
  );
}
