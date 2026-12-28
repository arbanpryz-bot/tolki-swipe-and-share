import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";

import { Avatar } from "@/components/Avatar";
import { LoadingIndicator } from "@/components/LoadingIndicator";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { fetchInbox, timeAgo } from "@/lib/data";

export const Route = createFileRoute("/_authenticated/inbox")({
  head: () => ({ meta: [{ title: "Inbox — TOLKI" }] }),
  component: InboxPage,
});

function InboxPage() {
  const { userId } = Route.useRouteContext();
  const { data: items = [], isLoading, isError } = useQuery({
    queryKey: ["inbox", userId],
    queryFn: () => fetchInbox(userId),
  });

  return (
    <div className="p-4">
      <h1 className="text-2xl font-bold">Inbox</h1>
      {isLoading && <LoadingIndicator label="Loading inbox" />}
      {isError && (
        <p className="py-12 text-center text-sm text-muted-foreground">
          Could not load your activity. Check your connection and open Inbox again.
        </p>
      )}
      {!isLoading && !isError && items.length === 0 && (
        <p className="py-12 text-center text-sm text-muted-foreground">
          Nothing yet. New followers, likes and comments on your videos show here.
        </p>
      )}
      <ul className="mt-4 space-y-4">
        {items.map((item) => {
          const row = (
            <>
              <Avatar path={item.avatarPath} name={item.username} className="h-11 w-11" />
              <p className="min-w-0 break-words text-sm">
                <span className="inline-flex items-center gap-1 font-semibold">@{item.username}{item.verified && <VerifiedBadge className="h-3.5 w-3.5 text-sky-400" />}</span> {item.text}
              </p>
              <span className="text-xs text-muted-foreground">{timeAgo(item.at)}</span>
            </>
          );
          const layout = "grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3";
          return (
            <li key={item.key}>
              {item.videoId ? (
                <Link to="/home" search={{ v: item.videoId }} className={layout}>
                  {row}
                </Link>
              ) : (
                <div className={layout}>{row}</div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
