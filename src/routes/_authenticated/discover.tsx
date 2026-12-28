import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Search } from "lucide-react";

import { LoadingIndicator } from "@/components/LoadingIndicator";
import { VideoThumb } from "@/components/VideoThumb";
import { fetchFeed } from "@/lib/data";

export const Route = createFileRoute("/_authenticated/discover")({
  head: () => ({ meta: [{ title: "Discover — TOLKI" }] }),
  component: DiscoverPage,
});

function DiscoverPage() {
  const { userId } = Route.useRouteContext();
  const { data: videos = [], isLoading, isError } = useQuery({
    queryKey: ["feed", userId, "trending"],
    queryFn: () => fetchFeed(userId, { trending: true }),
  });

  return (
    <div className="p-4">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Discover</h1>
          <p className="text-sm text-muted-foreground">Trending — most viewed first</p>
        </div>
        <Link to="/search" aria-label="Search" className="grid h-10 w-10 place-items-center">
          <Search className="h-6 w-6" />
        </Link>
      </header>
      {isLoading && <LoadingIndicator label="Loading discover feed" />}
      {isError && (
        <p className="py-12 text-center text-sm text-muted-foreground">
          Could not load videos. Check your connection and open Discover again.
        </p>
      )}
      <ul className="mt-4 grid grid-cols-3 gap-1">
        {videos.map((v) => (
          <li key={v.id}>
            <VideoThumb item={v} />
          </li>
        ))}
      </ul>
    </div>
  );
}
