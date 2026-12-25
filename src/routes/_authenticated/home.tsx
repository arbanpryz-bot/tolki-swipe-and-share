import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Heart, MessageCircle, Play, Volume2, VolumeX } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Avatar } from "@/components/Avatar";
import { CommentsSheet } from "@/components/CommentsSheet";
import { Logo } from "@/components/Logo";
import { supabase } from "@/integrations/supabase/client";
import { compact, fetchFeed, useMediaUrl, type FeedItem } from "@/lib/data";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/home")({
  head: () => ({ meta: [{ title: "Home — TOLKI" }] }),
  component: HomePage,
});

function HomePage() {
  const { userId } = Route.useRouteContext();
  const qc = useQueryClient();
  const scroller = useRef<HTMLDivElement>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [commentsFor, setCommentsFor] = useState<string | null>(null);

  const { data: feed = [], isLoading, isError } = useQuery({
    queryKey: ["feed", userId],
    queryFn: () => fetchFeed(userId),
  });

  const ids = feed.map((f) => f.id).join(",");
  useEffect(() => {
    const root = scroller.current;
    if (!root) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = (entry.target as HTMLElement).dataset["id"];
          if (entry.isIntersecting && id) setActiveId(id);
        }
      },
      { root, threshold: 0.6 },
    );
    for (const el of root.children) observer.observe(el);
    return () => observer.disconnect();
  }, [ids]);

  const like = useMutation({
    mutationFn: async (item: FeedItem) => {
      const { error } = item.liked
        ? await supabase.from("likes").delete().eq("video_id", item.id).eq("user_id", userId)
        : await supabase.from("likes").insert({ video_id: item.id, user_id: userId });
      if (error) throw error;
    },
    onMutate: (item) => {
      qc.setQueryData<FeedItem[]>(["feed", userId], (old) =>
        old?.map((f) =>
          f.id === item.id
            ? { ...f, liked: !item.liked, likes: f.likes + (item.liked ? -1 : 1) }
            : f,
        ),
      );
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ["feed"] });
      void qc.invalidateQueries({ queryKey: ["stats"] });
    },
  });

  const follow = useMutation({
    mutationFn: async (item: FeedItem) => {
      if (!item.userId) return;
      const { error } = item.following
        ? await supabase
            .from("follows")
            .delete()
            .eq("follower_id", userId)
            .eq("following_id", item.userId)
        : await supabase.from("follows").insert({ follower_id: userId, following_id: item.userId });
      if (error) throw error;
    },
    onMutate: (item) => {
      qc.setQueryData<FeedItem[]>(["feed", userId], (old) =>
        old?.map((f) => (f.userId === item.userId ? { ...f, following: !item.following } : f)),
      );
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ["feed"] });
      void qc.invalidateQueries({ queryKey: ["stats"] });
    },
  });

  return (
    <div className="relative h-full bg-black">
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center gap-1.5 bg-linear-to-b from-black/70 to-transparent p-4">
        <Logo className="h-6 w-6 text-primary" />
        <span className="text-lg font-bold tracking-[0.18em]">TOLKI</span>
      </div>
      <div
        ref={scroller}
        className="h-full snap-y snap-mandatory overflow-y-scroll [scrollbar-width:none]"
      >
        {feed.map((item) => (
          <VideoCard
            key={item.id}
            item={item}
            active={item.id === activeId}
            muted={muted}
            setMuted={setMuted}
            onLike={() => !like.isPending && like.mutate(item)}
            onFollow={
              item.userId && item.userId !== userId
                ? () => !follow.isPending && follow.mutate(item)
                : null
            }
            onComment={() => setCommentsFor(item.id)}
          />
        ))}
        {isLoading && (
          <div className="grid h-full place-items-center text-muted-foreground">Loading…</div>
        )}
        {isError && (
          <div className="grid h-full place-items-center px-8 text-center text-muted-foreground">
            Could not load videos. Check your connection and open Home again.
          </div>
        )}
      </div>
      <CommentsSheet videoId={commentsFor} userId={userId} onClose={() => setCommentsFor(null)} />
    </div>
  );
}

type CardProps = {
  item: FeedItem;
  active: boolean;
  muted: boolean;
  setMuted: (muted: boolean) => void;
  onLike: () => void;
  onFollow: (() => void) | null;
  onComment: () => void;
};

function VideoCard({ item, active, muted, setMuted, onLike, onFollow, onComment }: CardProps) {
  const video = useRef<HTMLVideoElement>(null);
  const signed = useMediaUrl("videos", item.storagePath);
  const src = item.videoUrl ?? signed;
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const el = video.current;
    if (!el || !src) return;
    if (!active) {
      el.pause();
      el.currentTime = 0;
      setPaused(false);
    } else if (paused) {
      el.pause();
    } else {
      // Browsers block sound until the first tap: fall back to muted playback.
      el.play().catch((e: unknown) => {
        if (e instanceof DOMException && e.name === "NotAllowedError" && !el.muted) setMuted(true);
      });
    }
  }, [active, paused, src, muted, setMuted]);

  const action = "flex flex-col items-center gap-1 text-xs font-semibold drop-shadow";

  return (
    <section data-id={item.id} className="relative h-full snap-start snap-always overflow-hidden">
      <video
        ref={video}
        src={src}
        loop
        playsInline
        muted={muted}
        preload={active ? "auto" : "none"}
        className="h-full w-full object-cover"
      />
      <button
        type="button"
        aria-label={paused ? "Play video" : "Pause video"}
        onClick={() => setPaused((p) => !p)}
        className="absolute inset-0 grid place-items-center"
      >
        {paused && <Play className="h-20 w-20 fill-white/70 text-white/70" />}
      </button>
      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-linear-to-t from-black/80 to-transparent p-4 pr-20 pt-16">
        <div className="flex items-center gap-2 font-semibold">
          <Avatar path={item.avatarPath} name={item.username} className="h-8 w-8 text-sm" />
          <span className="truncate">@{item.username}</span>
          {onFollow && (
            <button
              type="button"
              onClick={onFollow}
              aria-pressed={item.following}
              className={cn(
                "pointer-events-auto shrink-0 rounded-full px-3 py-1 text-xs font-semibold",
                item.following ? "border border-white/60" : "bg-primary text-primary-foreground",
              )}
            >
              {item.following ? "Following" : "Follow"}
            </button>
          )}
        </div>
        {item.caption && <p className="mt-2 break-words text-sm">{item.caption}</p>}
      </div>
      <div className="absolute bottom-6 right-3 flex flex-col items-center gap-5">
        <button type="button" onClick={onLike} aria-pressed={item.liked} className={action}>
          <Heart className={cn("h-9 w-9", item.liked ? "fill-primary text-primary" : "fill-white")} />
          <span aria-label={`${item.likes} likes`}>{compact(item.likes)}</span>
        </button>
        <button type="button" onClick={onComment} className={action}>
          <MessageCircle className="h-9 w-9 fill-white" />
          <span aria-label={`${item.comments} comments`}>{compact(item.comments)}</span>
        </button>
        <button
          type="button"
          onClick={() => setMuted(!muted)}
          aria-label={muted ? "Unmute" : "Mute"}
          className="grid h-10 w-10 place-items-center rounded-full bg-black/50"
        >
          {muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
        </button>
      </div>
    </section>
  );
}
