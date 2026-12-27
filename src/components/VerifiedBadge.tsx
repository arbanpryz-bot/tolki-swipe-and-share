import { BadgeCheck } from "lucide-react";
export function VerifiedBadge({ className = "inline-block h-4 w-4 text-sky-400" }: { className?: string }) {
  return <BadgeCheck aria-label="Verified" role="img" className={className} />;
}
