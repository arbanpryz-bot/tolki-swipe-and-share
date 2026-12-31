import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Music } from "lucide-react";

import { Avatar } from "@/components/Avatar";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { VideoThumb } from "@/components/VideoThumb";
import { fetchFeed, isUuid, soundName } from "@/lib/data";

export const Route = createFileRoute("/_authenticated/sound/$soundId")({
  head: () => ({ meta: [{ title: "Sound — TOLKI" }] }),
  component: SoundPage,
});

function SoundPage() {
  const { userId } = Route.useRouteContext();
  const { soundId } = Route.useParams();
  const valid = isUuid(soundId);
  const list = useQuery({
    queryKey: ["feed", userId, "sound", soundId],
    enabled: valid,
    queryFn: () => fetchFeed(userId, { sound: soundId }),
  });
  const videos = list.data ?? [];
  const original = videos.find((v) => v.id === soundId);
  // The original video comes first, then the newest videos that use the sound.
  const ordered = original ? [original, ...videos.filter((v) => v.id !== soundId)] : videos;
  const owner = original?.username ?? videos[0]?.soundOwner;

  return (
    <div className="flex min-h-full flex-col gap-4 p-4">
      <button
        type="button"
        onClick={() => window.history.back()}
        aria-label="Back"
        className="grid h-10 w-10 place-items-center self-start rounded-full bg-card"
      >
        <ArrowLeft className="h-5 w-5" />
      </button>
      {list.isLoading && <p className="text-muted-foreground">Loading…</p>}
      {list.isError && <p className="text-muted-foreground">Could not load this sound. Try again.</p>}
      {(!valid || (list.isSuccess && !owner)) && (
        <p className="text-muted-foreground">This sound is no longer available.</p>
      )}
      {owner && (
        <>
          <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-4">
            <span className="grid h-24 w-24 place-items-center rounded-2xl bg-card text-primary">
              <Music className="h-10 w-10" />
            </span>
            <div className="min-w-0">
              <h1 className="break-words text-xl font-bold">{soundName(owner)}</h1>
              {original?.userId ? (
                <Link
                  to="/profile"
                  search={{ user: original.userId }}
                  className="mt-2 flex min-w-0 items-center gap-2 text-sm text-muted-foreground"
                >
                  <Avatar path={original.avatarPath} name={original.username} className="h-7 w-7 text-xs" />
                  <span className="truncate">{original.displayName}</span>
                  {original.verified && <VerifiedBadge />}
                </Link>
              ) : (
                <p className="mt-2 truncate text-sm text-muted-foreground">@{owner}</p>
              )}
              <p className="mt-1 text-sm text-muted-foreground">
                {videos.length} {videos.length === 1 ? "video" : "videos"}
              </p>
            </div>
          </div>
          <Link
            to="/post"
            search={{ sound: soundId }}
            className="grid h-12 place-items-center rounded-md bg-primary text-base font-semibold text-primary-foreground shadow-glow"
          >
            Use sound
          </Link>
          <div className="grid grid-cols-3 gap-1">
            {ordered.map((item) => (
              <VideoThumb key={item.id} item={item} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
