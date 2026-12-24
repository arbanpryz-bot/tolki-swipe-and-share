import { useMediaUrl } from "@/lib/data";
import { cn } from "@/lib/utils";

export function Avatar({
  path,
  name,
  className,
}: {
  path: string | null | undefined;
  name: string;
  className?: string;
}) {
  const url = useMediaUrl("avatars", path);
  return (
    <div
      className={cn(
        "grid shrink-0 place-items-center overflow-hidden rounded-full bg-secondary font-semibold uppercase text-foreground",
        className,
      )}
    >
      {url ? <img src={url} alt="" className="h-full w-full object-cover" /> : name.charAt(0)}
    </div>
  );
}
