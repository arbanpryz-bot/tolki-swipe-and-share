import { BadgeCheck } from "lucide-react";

export function VerifiedBadge({ className = "inline-block h-4 w-4 shrink-0" }: { className?: string }) {
  return (
    <span
      role="img"
      aria-label="Verified"
      title="Verified"
      className={`inline-grid h-[17px] w-[17px] shrink-0 place-items-center rounded-full border-[2px] border-sky-400 bg-white ${className}`}
    >
      <BadgeCheck className="h-[11px] w-[11px] fill-sky-400 text-sky-400 stroke-white" strokeWidth={3} />
    </span>
  );
}
