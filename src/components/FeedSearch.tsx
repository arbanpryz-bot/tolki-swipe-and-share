import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Avatar } from "@/components/Avatar";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { fetchFeed, searchPeople, useMediaUrl, type FeedItem } from "@/lib/data";

const shadow = "drop-shadow-[0_1px_2px_black]";

// Search bar laid over the feed. The feed stays mounted underneath, so closing
// the search shows the same video at the same place.
export function FeedSearch({ userId, onClose }: { userId: string; onClose: () => void }) {
  const [text, setText] = useState("");
  const [term, setTerm] = useState("");
  const input = useRef<HTMLInputElement>(null);

  // The search runs shortly after typing stops.
  useEffect(() => {
    const timer = window.setTimeout(() => setTerm(text.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [text]);

  const people = useQuery({
    queryKey: ["people", term],
    enabled: !!term,
    queryFn: () => searchPeople(term),
  });
  const videos = useQuery({
    queryKey: ["feed", userId, "search", term],
    enabled: !!term,
    queryFn: () => fetchFeed(userId, { search: term }),
  });

  const loading = people.isLoading || videos.isLoading;
  const failed = people.isError || videos.isError;
  const users = people.data ?? [];
  const clips = videos.data ?? [];
  const heading = "px-4 pb-1 pt-4 text-xs font-semibold uppercase tracking-wide text-white/60";

  return (
    <div
      role="search"
      onKeyDown={(e) => e.key === "Escape" && onClose()}
      className="pointer-events-none absolute inset-0 z-30 flex flex-col text-white"
    >
      <div className="pointer-events-auto grid grid-cols-[2.5rem_minmax(0,1fr)] items-center gap-1 bg-linear-to-b from-black/70 to-transparent px-3 py-3">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close search"
          className={`grid h-10 w-10 place-items-center ${shadow}`}
        >
          <ArrowLeft className="h-6 w-6" />
        </button>
        <div className="relative">
          <input
            ref={input}
            type="text"
            inputMode="search"
            enterKeyHint="search"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Search Tolki"
            aria-label="Search Tolki"
            autoFocus
            maxLength={60}
            className="h-10 w-full rounded-full border border-white/30 bg-black/30 pl-4 pr-10 text-base text-white outline-hidden backdrop-blur-sm placeholder:text-white/70 focus:border-white/70"
          />
          {text && (
            <button
              type="button"
              onClick={() => {
                setText("");
                setTerm("");
                input.current?.focus();
              }}
              aria-label="Clear search"
              className="absolute right-0 top-0 grid h-10 w-10 place-items-center"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>
      </div>

      {term && (
        <div
          data-testid="search-results"
          className="pointer-events-auto min-h-0 flex-1 overflow-y-auto bg-black/85 pb-4 backdrop-blur-sm"
        >
          {loading && <p className="py-10 text-center text-sm text-white/70">Searching…</p>}
          {failed && (
            <p className="px-8 py-10 text-center text-sm text-white/70">
              Search did not work. Check your connection and try again.
            </p>
          )}
          {!loading && !failed && users.length === 0 && clips.length === 0 && (
            <p className="px-8 py-10 text-center text-sm text-white/70">
              Nothing found for “{term}”.
            </p>
          )}
          {users.length > 0 && (
            <>
              <h2 className={heading}>Users</h2>
              <ul>
                {users.map((p) => (
                  <li key={p.id}>
                    <Link
                      to="/profile"
                      search={{ user: p.id }}
                      className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 px-4 py-2 active:bg-white/10"
                    >
                      <Avatar path={p.avatar_path} name={p.display_name} className="h-11 w-11 text-lg" />
                      <span className="min-w-0">
                        <span className="flex items-center gap-1 font-semibold">
                          <span className="truncate">{p.display_name}</span>
                          {p.is_verified && <VerifiedBadge />}
                        </span>
                        <span className="block truncate text-sm text-white/60">@{p.username}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
          {clips.length > 0 && (
            <>
              <h2 className={heading}>Videos</h2>
              <ul>
                {clips.map((v) => (
                  <li key={v.id}>
                    <VideoRow item={v} onOpen={onClose} />
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function VideoRow({ item, onOpen }: { item: FeedItem; onOpen: () => void }) {
  const signed = useMediaUrl("videos", item.storagePath);
  const src = item.videoUrl ?? signed;
  return (
    <Link
      to="/home"
      search={{ v: item.id }}
      onClick={onOpen}
      className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 px-4 py-2 active:bg-white/10"
    >
      <span className="block h-16 w-11 shrink-0 overflow-hidden rounded-md bg-white/10">
        {src && (
          <video
            src={`${src}#t=0.1`}
            preload="metadata"
            muted
            playsInline
            className="h-full w-full object-cover"
          />
        )}
      </span>
      <span className="min-w-0">
        <span className="line-clamp-2 break-words text-sm font-medium">
          {item.caption || "No caption"}
        </span>
        <span className="block truncate text-sm text-white/60">@{item.username}</span>
      </span>
    </Link>
  );
}
