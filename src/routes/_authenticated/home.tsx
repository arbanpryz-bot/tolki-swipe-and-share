import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Bookmark,
  Check,
  Heart,
  MessageCircle,
  Play,
  Plus,
  Search,
  Share2,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { toast } from "sonner";

import { Avatar } from "@/components/Avatar";
import { CaptionText } from "@/components/CaptionText";
import { LoadingIndicator } from "@/components/LoadingIndicator";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { CommentsSheet } from "@/components/CommentsSheet";
import { Logo } from "@/components/Logo";
import { UploadProgressBanner } from "@/components/UploadProgressBanner";
import { supabase } from "@/integrations/supabase/client";
import { compact, fetchFeed, useFeedActions, useMediaUrl, type FeedItem } from "@/lib/data";
import { cn } from "@/lib/utils";

type HomeSearch = { tab?: "following"; v?: string };
const EMPTY_FEED: FeedItem[] = [];
const videoFrameCache = new Map<string, string>();

export const Route = createFileRoute("/_authenticated/home")({
  validateSearch: (search: Record<string, unknown>): HomeSearch => ({
    ...(search["tab"] === "following" ? { tab: "following" as const } : {}),
    ...(typeof search["v"] === "string" && search["v"] ? { v: search["v"] } : {}),
  }),
  head: () => ({ meta: [{ title: "Home — TOLKI" }] }),
  component: HomePage,
});

function HomePage() {
  const { userId } = Route.useRouteContext();
  const { tab, v } = Route.useSearch();
  const following = tab === "following";
  // A video opened from Discover, Search or Inbox plays first in For You.
  const openId = following ? undefined : v;
  const scroller = useRef<HTMLDivElement>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [commentsFor, setCommentsFor] = useState<string | null>(null);
  const [cycles, setCycles] = useState(1);
  const { like, save, follow } = useFeedActions(userId);

  const list = useQuery({
    queryKey: ["feed", userId, following ? "following" : "all"],
    queryFn: async () => {
      const items = await fetchFeed(userId, { following });
      try {
        const seen = new Set<string>(JSON.parse(sessionStorage.getItem(`tolki:seen:${userId}`) ?? "[]"));
        return items.filter((item) => !seen.has(item.id) || item.id === activeId);
      } catch {
        return items;
      }
    },
  });
  const opened = useQuery({
    queryKey: ["feed", userId, "one", openId],
    enabled: !!openId,
    queryFn: () => fetchFeed(userId, openId ? { id: openId } : {}),
  });
  const isLoading = list.isLoading || opened.isLoading;
  const first = openId ? (opened.data ?? EMPTY_FEED) : EMPTY_FEED;
  const feed = useMemo(
    () => isLoading ? [] : [...first, ...(list.data ?? []).filter((f) => f.id !== first[0]?.id)],
    [isLoading, first, list.data],
  );
  const displayedFeed = useMemo(() => {
    if (following || feed.length === 0) return feed.map((item) => ({ item, cycle: 0 }));
    const result: Array<{ item: FeedItem; cycle: number }> = [];
    for (let cycle = 0; cycle < cycles; cycle++) {
      const batch = [...feed];
      if (cycle > 0) {
        for (let i = batch.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [batch[i], batch[j]] = [batch[j], batch[i]];
        }
        if (result.length && batch[0]?.id === result[result.length - 1]?.item.id) {
          const swap = batch.findIndex((item) => item.id !== batch[0]?.id);
          if (swap > 0) [batch[0], batch[swap]] = [batch[swap]!, batch[0]!];
        }
      }
      for (const item of batch) result.push({ item, cycle });
    }
    return result;
  }, [feed, following, cycles]);

  useEffect(() => {
    if (!activeId) return;
    try {
      const key = `tolki:seen:${userId}`;
      const seen = new Set<string>(JSON.parse(sessionStorage.getItem(key) ?? "[]"));
      seen.add(activeId);
      sessionStorage.setItem(key, JSON.stringify([...seen]));
    } catch {
      // Browsers with blocked session storage still get a unique, non-repeating feed list.
    }
  }, [activeId, userId]);

  const view = `${tab ?? "all"}:${openId ?? ""}`;
  const ids = displayedFeed.map(({ item, cycle }) => `${item.id}:${cycle}`).join(",");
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
  }, [ids, view]);

  const tabClass = (selected: boolean) =>
    cn(
      "border-b-2 pb-1 text-base drop-shadow-[0_1px_2px_black]",
      selected ? "border-white font-bold text-white" : "border-transparent font-semibold text-white/60",
    );

  return (
    <div className="relative h-full bg-transparent">
      <div className="pointer-events-none absolute inset-x-0 top-0 z-30 grid grid-cols-[2.5rem_minmax(0,1fr)_5.5rem] items-center bg-linear-to-b from-black/70 to-transparent px-3 py-3">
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
        <div className="pointer-events-auto flex items-center justify-end gap-1">
          <button
            type="button"
            onClick={() => setMuted(!muted)}
            aria-label={muted ? "Unmute videos" : "Mute videos"}
            className="grid h-10 w-10 place-items-center rounded-full bg-black/40 text-white"
          >
            {muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
          </button>
          <Link
            to="/search"
            aria-label="Search"
            className="grid h-10 w-10 place-items-center drop-shadow-[0_1px_2px_black]"
          >
            <Search className="h-6 w-6" />
          </Link>
        </div>
      </div>
      <UploadProgressBanner />
      <div
        key={view}
        ref={scroller}
        className="h-full snap-y snap-mandatory overflow-y-scroll [scrollbar-width:none]"
      >
        {feed.map((item, index) => (
          <VideoCard
            key={item.id}
            item={item}
            currentUserId={userId}
            preload={index > feed.findIndex((entry) => entry.id === activeId) && index <= feed.findIndex((entry) => entry.id === activeId) + 2}
            active={item.id === activeId}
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
        ))}
        {isLoading && (
          <LoadingIndicator label="Loading videos" />
        )}
        {(list.isError || opened.isError) && (
          <div className="grid h-full place-items-center px-8 text-center text-muted-foreground">
            Could not load videos. Check your connection and open Home again.
          </div>
        )}
        {following && list.isSuccess && feed.length === 0 && (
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
  currentUserId: string;
  active: boolean;
  preload: boolean;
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
  currentUserId,
  active,
  preload,
  muted,
  setMuted,
  onLike,
  onSave,
  onFollow,
  onComment,
}: CardProps) {
  const video = useRef<HTMLVideoElement>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const soundSource = useQuery({
    queryKey: ["sound-source-video", item.soundSourceVideoId],
    enabled: !!item.soundSourceVideoId,
    queryFn: async () => {
      const { data, error } = await supabase.from("videos").select("storage_path,video_url,profiles!videos_user_id_fkey(username,display_name)").eq("id", item.soundSourceVideoId!).single();
      if (error) throw error;
      return data;
    },
  });
  const soundStorageUrl = useMediaUrl("videos", soundSource.data?.storage_path);
  const soundUrl = soundSource.data?.video_url ?? soundStorageUrl;
  const soundOwnerDisplayName = soundSource.data?.profiles?.display_name ?? item.displayName;
  const signed = useMediaUrl("videos", item.storagePath);
  const storedThumbnail = useMediaUrl("videos", item.thumbnailPath);
  const avatarSigned = useMediaUrl("avatars", item.avatarPath);
  const src = item.videoUrl ?? signed;
  const [thumbnail, setThumbnail] = useState<string | null>(() => videoFrameCache.get(item.id) ?? null);
  const poster = storedThumbnail ?? thumbnail ?? avatarSigned ?? undefined;
  const [showPoster, setShowPoster] = useState(true);
  const frameCallback = useRef<number | null>(null);
  const thumbnailSaved = useRef(false);
  const lastFrameSecond = useRef(-1);
  const [paused, setPaused] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [hearts, setHearts] = useState<TapHeart[]>([]);
  const tapTimer = useRef<number | null>(null);
  const counted = useRef(false);

  useEffect(() => {
    setShowPoster(true);
    if (frameCallback.current !== null && video.current?.cancelVideoFrameCallback) video.current.cancelVideoFrameCallback(frameCallback.current);
    frameCallback.current = null;
    if (src) setBuffering(true);
  }, [src, item.id]);

  function holdPoster() {
    const el = video.current;
    if (frameCallback.current !== null && el?.cancelVideoFrameCallback) {
      el.cancelVideoFrameCallback(frameCallback.current);
    }
    frameCallback.current = null;
    setBuffering(true);
    setShowPoster(true);
  }

  function revealVideoAfterFrame(el: HTMLVideoElement) {
    // `playing` can fire before the first decoded frame is painted. Keep the
    // poster above the video until a real frame at a positive timestamp exists.
    if (el.currentTime <= 0 || el.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
    if (typeof el.requestVideoFrameCallback === "function") {
      if (frameCallback.current !== null) return;
      frameCallback.current = el.requestVideoFrameCallback((_now, metadata) => {
        frameCallback.current = null;
        if (el.currentTime > 0 && metadata.mediaTime > 0 && !el.paused && !el.ended) {
          setBuffering(false);
          setShowPoster(false);
        }
      });
      return;
    }
    // Fallback for browsers without requestVideoFrameCallback.
    if (el.currentTime > 0 && !el.paused && !el.ended) {
      setBuffering(false);
      setShowPoster(false);
    }
  }

  useEffect(() => {
    const el = video.current;
    if (!el || !src) return;
    el.volume = Math.max(0, Math.min(1, item.originalVolume));
    if (!active) {
      el.pause();
      el.currentTime = 0;
      setCurrentTime(0);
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

  useEffect(() => {
    const player = audio.current;
    if (!player || !item.soundSourceVideoId || !soundUrl) return;
    player.volume = Math.max(0, Math.min(1, item.musicVolume));
    if (!active || muted || paused) {
      player.pause();
      return;
    }
    const target = video.current?.currentTime ?? 0;
    if (Math.abs(player.currentTime - target) > 0.6) player.currentTime = target;
    void player.play().catch(() => setMuted(true));
    return () => player.pause();
  }, [active, muted, paused, item.soundSourceVideoId, soundUrl, setMuted]);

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
    <section data-id={item.id} style={{ backgroundImage: poster ? `url("${poster}")` : undefined, backgroundSize: "cover", backgroundPosition: "center" }} className="relative h-full snap-start snap-always overflow-hidden bg-gradient-to-br from-slate-800 via-slate-900 to-neutral-800">
      <video
        ref={video}
        src={src}
        poster={poster}
        onWaiting={holdPoster}
        onStalled={holdPoster}
        onCanPlay={() => { /* Keep poster visible until a frame is actually rendered. */ }}
        onPlaying={(e) => revealVideoAfterFrame(e.currentTarget)}
        onLoadedData={(e) => {
          setBuffering(false);
          if (!videoFrameCache.has(item.id)) {
            try {
              const frame = e.currentTarget;
              const canvas = document.createElement("canvas");
              canvas.width = Math.min(frame.videoWidth || 480, 640);
              canvas.height = Math.round(canvas.width * (frame.videoHeight || 854) / (frame.videoWidth || 480));
              const context = canvas.getContext("2d");
              if (context) {
                context.drawImage(frame, 0, 0, canvas.width, canvas.height);
                const image = canvas.toDataURL("image/jpeg", 0.78);
                videoFrameCache.set(item.id, image);
                setThumbnail(image);
                if (!item.thumbnailPath && item.userId === currentUserId && !thumbnailSaved.current) {
                  thumbnailSaved.current = true;
                  void new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.78)).then(async (blob) => {
                    if (!blob) return;
                    const path = `${currentUserId}/thumbnails/${item.id}-${crypto.randomUUID()}.jpg`;
                    const { error: uploadError } = await supabase.storage.from("videos").upload(path, blob, {
                      contentType: "image/jpeg", upsert: true,
                    });
                    if (uploadError) throw uploadError;
                    const { error: saveError } = await supabase.from("videos")
                      .update({ thumbnail_path: path }).eq("id", item.id).eq("user_id", currentUserId);
                    if (saveError) throw saveError;
                  }).catch((error) => {
                    thumbnailSaved.current = false;
                    console.warn("[TOLKI video] legacy thumbnail backfill failed", item.id, error);
                  });
                }
              }
            } catch (error) {
              console.warn("[TOLKI video] first-frame thumbnail capture failed", item.id, error);
            }
          }
        }}
        onError={() => { holdPoster(); setBuffering(false); }}
        loop
        playsInline
        muted={muted}
        preload={active || preload ? "auto" : "metadata"}
        onLoadedMetadata={(e) => setDuration(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)}
        onDurationChange={(e) => setDuration(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)}
        onTimeUpdate={(e) => {
          const time = e.currentTarget.currentTime;
          setCurrentTime(time);
          if (time > 0) revealVideoAfterFrame(e.currentTarget);
          if (Math.floor(time) !== lastFrameSecond.current && e.currentTarget.readyState >= 2) {
            lastFrameSecond.current = Math.floor(time);
            try {
              const frame = e.currentTarget;
              const canvas = document.createElement("canvas");
              canvas.width = Math.min(frame.videoWidth || 480, 480);
              canvas.height = Math.round(canvas.width * (frame.videoHeight || 854) / (frame.videoWidth || 480));
              const context = canvas.getContext("2d");
              if (context) {
                context.drawImage(frame, 0, 0, canvas.width, canvas.height);
                const image = canvas.toDataURL("image/jpeg", 0.68);
                videoFrameCache.set(item.id, image);
                setThumbnail(image);
              }
            } catch { /* A cross-origin video may not allow frame capture. */ }
          }
          if (audio.current && item.soundSourceVideoId && Math.abs(audio.current.currentTime - time) > 0.8) audio.current.currentTime = time;
        }}
        style={{ filter: filterCss(item.filterName), backgroundColor: "transparent" }}
        className="absolute inset-0 z-[3] h-full w-full bg-transparent object-cover"
      />
      <div aria-hidden="true" className={cn("pointer-events-none absolute inset-0 z-[4] overflow-hidden", showPoster ? "visible opacity-100" : "invisible opacity-0")}>
        {poster ? <img src={poster} alt="" className="h-full w-full object-cover" /> : <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-slate-800 via-slate-900 to-neutral-800"><Avatar path={item.avatarPath} name={item.username} className="h-28 w-28 border-2 border-white/70 text-4xl" /></div>}
      </div>
      {buffering && active && src && <div className="pointer-events-none absolute inset-0 z-[5] grid place-items-center bg-transparent" aria-label="Loading video" role="status"><div className="relative h-8 w-8 animate-spin"><span className="absolute left-0 top-3 h-2.5 w-2.5 rounded-full bg-red-500" /><span className="absolute bottom-3 right-0 h-2.5 w-2.5 rounded-full bg-sky-400" /></div></div>}
      {item.soundSourceVideoId && soundUrl && <audio ref={audio} src={soundUrl} preload="auto" />}
      <button
        type="button"
        aria-label={paused ? "Play video" : "Pause video"}
        onClick={tap}
        className="absolute inset-0 grid place-items-center"
      >
        {paused && <Play className="h-8 w-8 fill-white text-white drop-shadow-lg" />}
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
          <Link to="/profile" search={{ user: item.userId }} className="pointer-events-auto inline-block truncate font-semibold">
            {item.displayName}{item.verified && <VerifiedBadge />}
          </Link>
        ) : (
          <p className="truncate font-semibold">{item.displayName}</p>
        )}
        {item.caption && <p className="mt-1 break-words text-sm"><CaptionText text={item.caption}/></p>}
        <Link to="/sound/$soundId" params={{ soundId: item.soundSourceVideoId ?? item.id }} className="pointer-events-auto mt-2 inline-flex max-w-full items-center gap-1.5 text-xs font-medium text-white/90"><span>♪</span><span className="truncate">Original audio · {soundOwnerDisplayName}</span></Link>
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
        <Link
          to="/sound/$soundId"
          params={{ soundId: item.soundSourceVideoId ?? item.id }}
          aria-label="Use original sound"
          className={action}
        >
          <Avatar path={item.avatarPath} name={item.displayName} className={`h-10 w-10 border-2 border-white ${active && !paused ? "animate-spin" : ""}`} />
          <span>Use Sound</span>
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

function filterCss(name: string) {
  const filters: Record<string,string> = { normal:"none", bright:"brightness(1.25) saturate(1.12)", warm:"sepia(.22) saturate(1.25)", cool:"hue-rotate(12deg) saturate(.9)", black_white:"grayscale(1)", vintage:"sepia(.38) contrast(1.12) saturate(.8)", beauty:"brightness(1.08) saturate(1.08) contrast(.96)" };
  return filters[name] ?? "none";
}
