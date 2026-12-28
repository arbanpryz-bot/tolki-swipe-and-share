import { Link } from "@tanstack/react-router";
import { Eye } from "lucide-react";

import { compact, useMediaUrl, type FeedItem } from "@/lib/data";

// A grid thumbnail with its view count. Opens the video in the feed unless onOpen is given.
export function VideoThumb({ item, onOpen }: { item: FeedItem; onOpen?: () => void }) {
  const signed = useMediaUrl("videos", item.storagePath);
  const poster = useMediaUrl("videos", item.thumbnailPath);
  const src = item.videoUrl ?? signed;
  const label = `Open video: ${item.caption || "no caption"}`;
  const frame = "relative block aspect-[9/14] w-full overflow-hidden rounded-md bg-card";
  const body = (
    <>
      {poster ? (
        <img src={poster} alt="" loading="lazy" className="h-full w-full object-cover" />
      ) : src ? (
        <video
          src={`${src}#t=0.1`}
          preload="metadata"
          muted
          playsInline
          className="h-full w-full object-cover"
        />
      ) : null}
      <span
        data-testid="views"
        className="absolute bottom-1 left-1.5 flex items-center gap-1 text-xs font-semibold drop-shadow-[0_1px_2px_black]"
      >
        <Eye className="h-3.5 w-3.5" />
        {compact(item.views)}
      </span>
    </>
  );
  return onOpen ? (
    <button type="button" onClick={onOpen} aria-label={label} className={frame}>
      {body}
    </button>
  ) : (
    <Link to="/home" search={{ v: item.id }} aria-label={label} className={frame}>
      {body}
    </Link>
  );
}
