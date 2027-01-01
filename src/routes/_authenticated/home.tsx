import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Bookmark,
  Check,
  Heart,
  MessageCircle,
  Music,
  Play,
  Plus,
  Search,
  Share2,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { toast } from "sonner";

import { Avatar } from "@/components/Avatar";
import { CommentsSheet } from "@/components/CommentsSheet";
import { FeedSearch } from "@/components/FeedSearch";
import { Logo } from "@/components/Logo";
import { PostingRing } from "@/components/PostingRing";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { supabase } from "@/integrations/supabase/client";
import { compact, fetchFeed, soundName, useFeedActions, useMediaUrl, type FeedItem } from "@/lib/data";
import { firstCycle, nextCycle } from "@/lib/feed";
import { cn } from "@/lib/utils";
import { inPreloadWindow, stopOtherVideos, unloadVideo } from "@/lib/video-playback";

type HomeSearch = { tab?: "following"; v?: string };

export const Route = createFileRoute("/_authenticated/home")({
  validateSearch: (search: Record<string, unknown>): HomeSearch => ({
    ...(search["tab"] === "following" ? { tab: "following" as const } : {}),
    ...(typeof search["v"] === "string" && search["v"] ? { v: search["v"] } : {}),
  }),
  head: () => ({ meta: [{ title: "Home — TOLKI" }] }),
  component: HomePage,
});

function readSeen(userId: string): Set<string> {
  try {
    const stored: unknown = JSON.parse(sessionStorage.getItem(`tolki:seen:${userId}`) ?? "[]");
    return new Set(Array.isArray(stored) ? stored.filter((x): x is string => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

/** One place in the never-ending feed; the same video comes back with a new key on each lap. */
type Slot = { key: string; id: string };

function HomePage() {
  const { userId } = Route.useRouteContext();
  const { tab, v } = Route.useSearch();
  const following = tab === "following";
  // A video opened from Discover, Search or Inbox plays first in For You.
  const openId = following ? undefined : v;
  const scroller = useRef<HTMLDivElement>(null);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const activeRef = useRef<string | null>(null);
  activeRef.current = activeKey;
  const [slots, setSlots] = useState<{ view: string; list: Slot[] }>({ view: "", list: [] });
  const [muted, setMuted] = useState(false);
  const [commentsFor, setCommentsFor] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const { like, save, follow } = useFeedActions(userId);

  const list = useQuery({
    queryKey: ["feed", userId, following ? "following" : "all"],
    queryFn: () => fetchFeed(userId, { following }),
  });
  const opened = useQuery({
    queryKey: ["feed", userId, "one", openId],
    enabled: !!openId,
    queryFn: () => fetchFeed(userId, openId ? { id: openId } : {}),
  });
  const isLoading = list.isLoading || opened.isLoading;
  const loaded = !isLoading && !!list.data;
  const first = openId ? (opened.data ?? []) : [];
  const pinned = first[0]?.id;
  const byId = new Map([...first, ...(list.data ?? [])].map((item) => [item.id, item]));
  const ids = loaded ? [...byId.keys()] : [];
  const idsKey = ids.join(",");
  const view = `${tab ?? "all"}:${openId ?? ""}`;

  // The order is decided once and stays put while likes and counts refresh.
  // Videos that arrive later (a new post) play right after the current one.
  useEffect(() => {
    if (!loaded) return;
    const all = idsKey ? idsKey.split(",") : [];
    setSlots((prev) => {
      if (prev.view !== view) {
        const rest = firstCycle(
          all.filter((id) => id !== pinned),
          readSeen(userId),
        );
        return {
          view,
          list: [...(pinned ? [pinned] : []), ...rest].map((id) => ({ key: `0:${id}`, id })),
        };
      }
      const have = new Set(prev.list.map((slot) => slot.id));
      const added = all.filter((id) => !have.has(id));
      if (added.length === 0) return prev;
      const at = prev.list.findIndex((slot) => slot.key === activeRef.current);
      const next = [...prev.list];
      next.splice(at + 1, 0, ...added.map((id) => ({ key: `new:${id}`, id })));
      return { view, list: next };
    });
  }, [idsKey, view, loaded, pinned, userId]);

  // The feed never ends: near the bottom, every video is added again in a new order.
  const slotCount = slots.view === view ? slots.list.length : 0;
  useEffect(() => {
    if (!idsKey || slotCount === 0) return;
    const all = idsKey.split(",");
    setSlots((prev) => {
      if (prev.view !== view || prev.list.length === 0) return prev;
      const at = Math.max(0, prev.list.findIndex((slot) => slot.key === activeKey));
      if (at < prev.list.length - 3) return prev;
      const lap = prev.list.length;
      const more = nextCycle(all, prev.list[prev.list.length - 1]?.id ?? null);
      return { view, list: [...prev.list, ...more.map((id) => ({ key: `${lap}:${id}`, id }))] };
    });
  }, [activeKey, slotCount, idsKey, view]);

  const shown = slots.view === view ? slots.list.filter((slot) => byId.has(slot.id)) : [];
  const activeIndex = Math.max(0, shown.findIndex((slot) => slot.key === activeKey));
  const activeId = shown.find((slot) => slot.key === activeKey)?.id;

  useEffect(() => {
    if (!activeId) return;
    try {
      const seen = readSeen(userId);
      seen.add(activeId);
      sessionStorage.setItem(`tolki:seen:${userId}`, JSON.stringify([...seen]));
    } catch {
      // Browsers with blocked session storage simply treat every video as new.
    }
  }, [activeId, userId]);

  const firstKey = shown[0]?.key;
  useEffect(() => {
    const root = scroller.current;
    if (!root) return;
    function updateActive() {
      if (!root || !root.clientHeight) return;
      const index = Math.round(root.scrollTop / root.clientHeight);
      const slot = root.children[index];
      const key = slot instanceof HTMLElement ? slot.dataset["key"] : undefined;
      if (!key) return;
      stopOtherVideos(root, slot);
      activeRef.current = key;
      setActiveKey(key);
    }
    updateActive();
    root.addEventListener("scroll", updateActive, { passive: true });
    return () => root.removeEventListener("scroll", updateActive);
  }, [shown.length, firstKey, view]);

  const tabClass = (selected: boolean) =>
    cn(
      "border-b-2 pb-1 text-base drop-shadow-[0_1px_2px_black]",
      selected ? "border-white font-bold text-white" : "border-transparent font-semibold text-white/60",
    );

  return (
    <div className="relative h-full bg-black">
      {searching ? (
        <FeedSearch userId={userId} onClose={() => setSearching(false)} />
      ) : (
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 grid grid-cols-[2.5rem_minmax(0,1fr)_2.5rem] items-center bg-linear-to-b from-black/70 to-transparent px-3 py-3">
        <Logo className="h-7 w-7 text-primary" />
        <div className="pointer-events-auto flex justify-center gap-5">
          <Link
            to="/home"
            search={{ tab: "following" }}
            aria-current={following ? "page" : undefined}
            className={tabClass(following)}
          >
            Following
          </Link>
          <Link
            to="/home"
            search={{}}
            aria-current={following ? undefined : "page"}
            className={tabClass(!following)}
          >
            For You
          </Link>
        </div>
        <button
          type="button"
          onClick={() => setSearching(true)}
          aria-label="Search"
          className="pointer-events-auto grid h-10 w-10 place-items-center text-white drop-shadow-[0_1px_2px_black]"
        >
          <Search className="h-6 w-6" />
        </button>
      </div>
      )}
      <PostingRing />
      <div
        key={view}
        ref={scroller}
        className="h-full snap-y snap-mandatory overflow-y-scroll [scrollbar-width:none]"
      >
        {shown.map((slot, index) => {
          const item = byId.get(slot.id);
          return (
            <div key={slot.key} data-key={slot.key} className="h-full snap-start snap-always">
              {/* Only the videos around the current one are built, so the endless list stays light. */}
              {item && inPreloadWindow(index, activeIndex) && (
                <VideoCard
                  item={item}
                  active={index === activeIndex}
                  muted={muted}
                  setMuted={setMuted}
                  onLike={() => !like.isPending && like.mutate(item)}
                  onSave={() => !save.isPending && save.mutate(item)}
                  onFollow={
                    item.userId && item.userId !== userId
                      ? () =>
                          !follow.isPending &&
                          follow.mutate({ userId: item.userId ?? "", following: item.following })
                      : null
                  }
                  onComment={() => setCommentsFor(item.id)}
                />
              )}
            </div>
          );
        })}
        {isLoading && (
          <div className="grid h-full place-items-center text-muted-foreground">Loading…</div>
        )}
        {(list.isError || opened.isError) && (
          <div className="grid h-full place-items-center px-8 text-center text-muted-foreground">
            Could not load videos. Check your connection and open Home again.
          </div>
        )}
        {following && list.isSuccess && ids.length === 0 && (
          <div className="grid h-full place-items-center px-8 text-center text-muted-foreground">
            <p>
              No videos from people you follow yet. Tap the + under a profile picture in{" "}
              <Link to="/home" search={{}} className="font-semibold text-primary">
                For You
              </Link>{" "}
              to follow someone.
            </p>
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
  onSave: () => void;
  onFollow: (() => void) | null;
  onComment: () => void;
};

type TapHeart = { key: number; x: number; y: number };

function VideoCard({
  item,
  active,
  muted,
  setMuted,
  onLike,
  onSave,
  onFollow,
  onComment,
}: CardProps) {
  const video = useRef<HTMLVideoElement>(null);
  const signed = useMediaUrl("videos", item.storagePath);
  const src = item.videoUrl ?? signed;
  const [paused, setPaused] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [hearts, setHearts] = useState<TapHeart[]>([]);
  const tapTimer = useRef<number | null>(null);
  const counted = useRef(false);

  useEffect(() => {
    const el = video.current;
    // Restore the source on effect setup too: development may replay mount effects.
    if (el && src) el.setAttribute("src", src);
    return () => {
      if (el) unloadVideo(el);
      if (tapTimer.current !== null) window.clearTimeout(tapTimer.current);
    };
  }, [src]);

  useEffect(() => {
    const el = video.current;
    if (!el || !src) return;
    if (!active) {
      el.pause();
      el.currentTime = 0;
      setCurrentTime(0);
      setPaused(false);
    } else if (paused) {
      el.pause();
    } else {
      // Browsers block sound until the first tap: fall back to muted playback.
      let cancelled = false;
      el.play().then(() => {
        if (cancelled) el.pause();
      }).catch((e: unknown) => {
        if (!cancelled && e instanceof DOMException && e.name === "NotAllowedError" && !el.muted) setMuted(true);
      });
      return () => {
        cancelled = true;
        el.pause();
      };
    }
    return undefined;
  }, [active, paused, src, muted, setMuted]);

  // One view each time the video comes on screen and plays.
  useEffect(() => {
    if (!active) {
      counted.current = false;
      return;
    }
    if (counted.current || !src) return;
    counted.current = true;
    void supabase.rpc("increment_video_views", { p_video_id: item.id }).then(() => undefined);
  }, [active, src, item.id]);

  // One tap pauses or plays; two quick taps like the video and never unlike it.
  function tap(e: MouseEvent<HTMLButtonElement>) {
    if (tapTimer.current === null) {
      tapTimer.current = window.setTimeout(() => {
        tapTimer.current = null;
        setPaused((p) => !p);
      }, 250);
      return;
    }
    window.clearTimeout(tapTimer.current);
    tapTimer.current = null;
    const box = e.currentTarget.getBoundingClientRect();
    setHearts((h) => [...h, { key: Date.now(), x: e.clientX - box.left, y: e.clientY - box.top }]);
    if (!item.liked) onLike();
  }

  async function share() {
    const url = `${window.location.origin}/home?v=${item.id}`;
    try {
      if (typeof navigator.share === "function") {
        await navigator.share({ title: "TOLKI", text: item.caption || `@${item.username}`, url });
      } else {
        await navigator.clipboard.writeText(url);
        toast.success("Link copied");
      }
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) {
        toast.error("Could not share this video");
      }
    }
  }

  const action = "flex flex-col items-center gap-1 text-xs font-semibold";
  const icon = "h-9 w-9";

  return (
    <section data-id={item.id} className="relative h-full overflow-hidden">
      <video
        ref={video}
        src={src}
        loop
        playsInline
        muted={!active || muted}
        preload="auto"
        onLoadedMetadata={(e) => setDuration(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)}
        onDurationChange={(e) => setDuration(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        className="h-full w-full object-cover"
      />
      <button
        type="button"
        aria-label={paused ? "Play video" : "Pause video"}
        onClick={tap}
        className="absolute inset-0 grid place-items-center"
      >
        {paused && <Play className="h-20 w-20 fill-white/70 text-white/70" />}
      </button>
      <div className="absolute inset-x-4 bottom-1 z-20 pr-16 text-white drop-shadow-[0_1px_2px_black]">
        <div className="mb-1 flex justify-between text-[11px] font-medium tabular-nums">
          <span>{formatVideoTime(currentTime)}</span>
          <span>{formatVideoTime(duration)}</span>
        </div>
        <input
          type="range"
          min={0}
          max={duration || 0}
          step={0.1}
          value={Math.min(currentTime, duration || 0)}
          aria-label="Seek video"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => {
            const next = Number(e.currentTarget.value);
            if (video.current) video.current.currentTime = next;
            setCurrentTime(next);
          }}
          className="h-1.5 w-full cursor-pointer accent-white"
        />
      </div>
      {hearts.map((h) => (
        <Heart
          key={h.key}
          data-testid="tap-heart"
          onAnimationEnd={() => setHearts((all) => all.filter((x) => x.key !== h.key))}
          style={{ left: h.x, top: h.y }}
          className="pointer-events-none absolute -ml-14 -mt-14 h-28 w-28 animate-heart-pop fill-primary text-primary drop-shadow-lg"
        />
      ))}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-linear-to-t from-black/80 to-transparent p-4 pr-20 pt-16">
        {item.userId ? (
          <Link
            to="/profile"
            search={{ user: item.userId }}
            className="pointer-events-auto inline-flex max-w-full items-center gap-1 font-semibold"
          >
            <span className="truncate">{item.displayName}</span>
            {item.verified && <VerifiedBadge />}
          </Link>
        ) : (
          <p className="flex items-center gap-1 font-semibold">
            <span className="truncate">{item.displayName}</span>
            {item.verified && <VerifiedBadge />}
          </p>
        )}
        {item.caption && <p className="mt-1 break-words text-sm">{item.caption}</p>}
        <Link
          to="/sound/$soundId"
          params={{ soundId: item.soundId }}
          className="pointer-events-auto mt-1 flex max-w-full items-center gap-1.5 text-sm"
        >
          <Music className="h-4 w-4 shrink-0" />
          <span className="truncate">{soundName(item.soundOwner)}</span>
        </Link>
      </div>
      <div className="absolute bottom-5 right-2 flex w-14 flex-col items-center gap-4 text-white drop-shadow-[0_1px_3px_rgb(0_0_0/0.7)]">
        <div className="relative mb-2">
          {item.userId ? (
            <Link to="/profile" search={{ user: item.userId }} aria-label={`View @${item.username}'s profile`}>
              <Avatar path={item.avatarPath} name={item.username} className="h-12 w-12 border-2 border-white text-lg" />
            </Link>
          ) : (
            <Avatar path={item.avatarPath} name={item.username} className="h-12 w-12 border-2 border-white text-lg" />
          )}
          {onFollow && (
            <button
              type="button"
              onClick={onFollow}
              aria-pressed={item.following}
              aria-label={`${item.following ? "Unfollow" : "Follow"} @${item.username}`}
              className={cn(
                "absolute -bottom-3 left-1/2 grid h-6 w-6 -translate-x-1/2 place-items-center rounded-full",
                item.following ? "bg-white text-primary" : "bg-primary text-primary-foreground",
              )}
            >
              {item.following ? (
                <Check className="h-4 w-4" strokeWidth={3} />
              ) : (
                <Plus className="h-4 w-4" strokeWidth={3} />
              )}
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={onLike}
          aria-pressed={item.liked}
          aria-label="Like"
          className={action}
        >
          <Heart className={cn(icon, item.liked ? "fill-primary text-primary" : "fill-white")} />
          <span data-testid="like-count">{compact(item.likes)}</span>
        </button>
        <button type="button" onClick={onComment} aria-label="Comments" className={action}>
          <MessageCircle className={cn(icon, "fill-white")} />
          <span data-testid="comment-count">{compact(item.comments)}</span>
        </button>
        <button
          type="button"
          onClick={onSave}
          aria-pressed={item.saved}
          aria-label="Save"
          className={action}
        >
          <Bookmark
            className={cn(icon, item.saved ? "fill-yellow-400 text-yellow-400" : "fill-white")}
          />
          <span data-testid="save-count">{compact(item.saves)}</span>
        </button>
        <button type="button" onClick={share} aria-label="Share" className={action}>
          <Share2 className={cn(icon, "fill-white")} />
          Share
        </button>
        <button
          type="button"
          onClick={() => setMuted(!muted)}
          aria-label={muted ? "Unmute" : "Mute"}
          className="grid h-9 w-9 place-items-center rounded-full bg-black/50"
        >
          {muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
        </button>
        <Link
          to="/sound/$soundId"
          params={{ soundId: item.soundId }}
          aria-label="Use this sound"
          className="grid h-9 w-9 place-items-center rounded-full bg-black/50"
        >
          <Music className="h-5 w-5" />
        </Link>
      </div>
    </section>
  );
}

function formatVideoTime(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}
