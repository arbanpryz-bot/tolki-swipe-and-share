import { Check } from "lucide-react";

import { cn } from "@/lib/utils";

// Sky blue circle with a white tick, the same everywhere a verified name shows.
export function VerifiedBadge({ className }: { className?: string }) {
  return (
    <span
      role="img"
      aria-label="Verified"
      data-testid="verified-badge"
      className={cn(
        "inline-grid h-4 w-4 shrink-0 place-items-center rounded-full bg-sky-400 align-middle text-white",
        className,
      )}
    >
      <Check className="h-2.5 w-2.5" strokeWidth={4} />
    </span>
  );
}
