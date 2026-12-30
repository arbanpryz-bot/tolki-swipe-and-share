import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";

import { Avatar } from "@/components/Avatar";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { fetchFollowers } from "@/lib/data";

// Everyone who follows this person; tapping one opens their profile and videos.
export function FollowersDialog({
  profileId,
  name,
  viewerId,
  onClose,
}: {
  profileId: string;
  name: string;
  viewerId: string;
  onClose: () => void;
}) {
  const { data, isError } = useQuery({
    queryKey: ["followers", profileId],
    queryFn: () => fetchFollowers(profileId),
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[80dvh] max-w-sm overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Followers</DialogTitle>
          <DialogDescription>People who follow {name}.</DialogDescription>
        </DialogHeader>
        {isError ? (
          <p role="alert" className="py-6 text-center text-sm text-primary">Could not load followers. Try again.</p>
        ) : !data ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Loading…</p>
        ) : data.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">No followers yet.</p>
        ) : (
          <ul className="grid gap-1">
            {data.map((p) => (
              <li key={p.id}>
                <Link
                  to="/profile"
                  search={p.id === viewerId ? {} : { user: p.id }}
                  onClick={onClose}
                  className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-lg p-2 hover:bg-secondary"
                >
                  <Avatar path={p.avatar_path} name={p.display_name || p.username} className="h-11 w-11" />
                  <span className="min-w-0">
                    <span className="flex items-center gap-1 font-semibold">
                      <span className="truncate">{p.display_name || p.username}</span>
                      {p.is_verified && <VerifiedBadge />}
                    </span>
                    <span className="block truncate text-sm text-muted-foreground">@{p.username}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
