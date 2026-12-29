import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { useEffect, useState } from "react";

import { Avatar } from "@/components/Avatar";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { VideoThumb } from "@/components/VideoThumb";
import { Input } from "@/components/ui/input";
import { fetchFeed, searchPeople, useFeedActions, useFollowing } from "@/lib/data";
import { cn } from "@/lib/utils";

type SearchState = { q?: string; tab?: "videos" };

export const Route = createFileRoute("/_authenticated/search")({
  validateSearch: (search: Record<string, unknown>): SearchState => ({
    ...(typeof search["q"] === "string" && search["q"] ? { q: search["q"] } : {}),
    ...(search["tab"] === "videos" ? { tab: "videos" as const } : {}),
  }),
  head: () => ({ meta: [{ title: "Search — TOLKI" }] }),
  component: SearchPage,
});

function SearchPage() {
  const { userId } = Route.useRouteContext();
  const { q = "", tab } = Route.useSearch();
  const navigate = Route.useNavigate();
  const [text, setText] = useState(q);
  const showVideos = tab === "videos";

  // The search runs shortly after typing stops.
  useEffect(() => {
    const term = text.trim();
    if (term === q) return;
    const timer = window.setTimeout(() => {
      void navigate({
        to: ".",
        replace: true,
        search: { ...(term ? { q: term } : {}), ...(tab ? { tab } : {}) },
      });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [text, q, tab, navigate]);

  const people = useQuery({
    queryKey: ["people", q],
    enabled: !showVideos,
    queryFn: () => searchPeople(q),
  });
  const videos = useQuery({
    queryKey: ["feed", userId, "search", q],
    enabled: showVideos,
    queryFn: () => fetchFeed(userId, q ? { search: q } : {}),
  });
  const { data: following = [] } = useFollowing(userId);
  const { follow } = useFeedActions(userId);

  const active = showVideos ? videos : people;
  const count = showVideos ? (videos.data?.length ?? 0) : (people.data?.length ?? 0);
  const tabClass = (selected: boolean) =>
    cn(
      "border-b-2 pb-2 text-center text-sm font-semibold",
      selected ? "border-primary" : "border-transparent text-muted-foreground",
    );
  const keep = q ? { q } : {};

  return (
    <div className="p-4">
      <h1 className="sr-only">Search</h1>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Search people and videos"
          aria-label="Search"
          autoFocus
          maxLength={60}
          className="h-11 rounded-full bg-secondary pl-10"
        />
      </div>
      <div className="mt-4 grid grid-cols-2">
        <Link
          to="/search"
          search={keep}
          replace
          aria-current={!showVideos ? "page" : undefined}
          className={tabClass(!showVideos)}
        >
          Users
        </Link>
        <Link
          to="/search"
          search={{ ...keep, tab: "videos" }}
          replace
          aria-current={showVideos ? "page" : undefined}
          className={tabClass(showVideos)}
        >
          Videos
        </Link>
      </div>

      {active.isLoading && (
        <p className="py-12 text-center text-sm text-muted-foreground">Searching…</p>
      )}
      {active.isError && (
        <p className="py-12 text-center text-sm text-muted-foreground">
          Search did not work. Check your connection and try again.
        </p>
      )}
      {active.isSuccess && count === 0 && (
        <p className="py-12 text-center text-sm text-muted-foreground">
          No {showVideos ? "videos" : "users"} found{q && ` for “${q}”`}.
        </p>
      )}

      {showVideos ? (
        <ul className="mt-4 grid grid-cols-3 gap-1">
          {videos.data?.map((v) => (
            <li key={v.id}>
              <VideoThumb item={v} />
            </li>
          ))}
        </ul>
      ) : (
        <ul className="mt-4 space-y-4">
          {people.data?.map((p) => {
            const isFollowing = following.includes(p.id);
            return (
              <li key={p.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3">
                <Avatar path={p.avatar_path} name={p.display_name} className="h-12 w-12 text-lg" />
                <div className="min-w-0">
                  <p className="flex items-center gap-1 font-semibold">
                    <span className="truncate">{p.display_name}</span>
                    {p.is_verified && <VerifiedBadge />}
                  </p>
                  <p className="truncate text-sm text-muted-foreground">@{p.username}</p>
                </div>
                {p.id !== userId && (
                  <button
                    type="button"
                    aria-pressed={isFollowing}
                    aria-label={`${isFollowing ? "Unfollow" : "Follow"} @${p.username}`}
                    onClick={() =>
                      !follow.isPending && follow.mutate({ userId: p.id, following: isFollowing })
                    }
                    className={cn(
                      "rounded-full px-4 py-1.5 text-sm font-semibold",
                      isFollowing ? "border border-border" : "bg-primary text-primary-foreground",
                    )}
                  >
                    {isFollowing ? "Following" : "Follow"}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
