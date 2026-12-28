import { Link } from "@tanstack/react-router";
import {
  Bookmark,
  Check,
  Heart,
  MessageCircle,
  Play,
  Plus,
  Share2,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from "react";

import { Avatar } from "@/components/Avatar";
import { CaptionText } from "@/components/CaptionText";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { CommentsSheet } from "@/components/CommentsSheet";
import { ShareSheet } from "@/components/ShareSheet";
import { supabase } from "@/integrations/supabase/client";
import { compact, useFeedActions, useMediaUrl, type FeedItem } from "@/lib/data";
import { cn } from "@/lib/utils";

type Props = {
  item: FeedItem;
  preloadNext?: boolean;
  active: boolean;
  muted: boolean;
  setMuted: (muted: boolean) => void;
  userId: string;
};

type TapHeart = { key: number; x: number; y: number };

const LONG_PRESS_MS = 550;

/** One full-screen video slide: play/pause, double-tap like, right-side actions, comments and share. */
const playedVideoSources = new Set<string>();

export function VideoCard({ item, active, muted, setMuted, userId, preloadNext = false }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const signed = useMediaUrl("videos", item.storagePath);
  const src = item.videoUrl ?? signed;
  const [paused, setPaused] = useState(false);
  const [buffering, setBuffering] = useState(() => !!src && !playedVideoSources.has(src));
  const [hasPlayedFrame, setHasPlayedFrame] = useState(() => !!src && playedVideoSources.has(src));
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [hearts, setHearts] = useState<TapHeart[]>([]);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const tapTimer = useRef<number | null>(null);
  const pressTimer = useRef<number | null>(null);
  const pressedAt = useRef(0);
  const counted = useRef(false);
  const { like, save, follow } = useFeedActions(userId);

  useEffect(() => {
    if (!src) return;
    const alreadyPlayed = playedVideoSources.has(src);
    setHasPlayedFrame(alreadyPlayed);
    setBuffering(!alreadyPlayed);
    const el = video.current;
    if (!el) return;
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

  useEffect(() => () => {
    if (tapTimer.current !== null) window.clearTimeout(tapTimer.current);
    if (pressTimer.current !== null) window.clearTimeout(pressTimer.current);
  }, []);

  // One tap pauses or plays; two quick taps like the video and never unlike it.
  function tap(e: MouseEvent<HTMLButtonElement>) {
    if (Date.now() - pressedAt.current < 400) return;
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
    if (!item.liked) like.mutate(item);
  }

  // Holding the video opens the share menu, where Download Video lives.
  function pressStart() {
    if (shareOpen || commentsOpen) return;
    if (pressTimer.current !== null) window.clearTimeout(pressTimer.current);
    pressTimer.current = window.setTimeout(() => {
      pressTimer.current = null;
      pressedAt.current = Date.now();
      setShareOpen(true);
    }, LONG_PRESS_MS);
  }

  function pressEnd() {
    if (pressTimer.current !== null) {
      window.clearTimeout(pressTimer.current);
      pressTimer.current = null;
    }
  }

  const onFollow =
    item.userId && item.userId !== userId
      ? () => !follow.isPending && follow.mutate({ userId: item.userId ?? "", following: item.following })
      : null;

  const canLinkProfile = !!item.userId;
  const action = "flex flex-col items-center gap-1 text-xs font-semibold";
  const icon = "h-9 w-9";

  return (
    <section
      data-id={item.id}
      onPointerDown={pressStart}
      onPointerUp={pressEnd}
      onPointerCancel={pressEnd}
      onPointerMove={pressEnd}
      onContextMenu={(e) => e.preventDefault()}
      className="relative h-full snap-start snap-always overflow-hidden"
    >
      <video
        ref={video}
        src={src}
        loop
        playsInline
        muted={muted}
        preload={active || preloadNext ? "auto" : "metadata"}
        onLoadedData={() => { if (src) playedVideoSources.add(src); setHasPlayedFrame(true); setBuffering(false); }}
        onPlaying={() => { if (src) playedVideoSources.add(src); setHasPlayedFrame(true); setBuffering(false); }}
        onWaiting={() => setBuffering(true)}
        onStalled={() => setBuffering(true)}
        onLoadedMetadata={(e) => setDuration(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)}
        onDurationChange={(e) => setDuration(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        style={{ filter: filterCss(item.filterName) }}
        className="h-full w-full bg-black object-cover"
      />
      {active && buffering && src && <div className={cn("pointer-events-none absolute inset-0 z-[5] grid place-items-center", hasPlayedFrame ? "bg-transparent" : "bg-black")} role="status" aria-label="Loading video"><div className="relative h-8 w-8 animate-spin"><span className="absolute left-0 top-3 h-2.5 w-2.5 rounded-full bg-red-500" /><span className="absolute bottom-3 right-0 h-2.5 w-2.5 rounded-full bg-sky-400" /></div></div>}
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
          onPointerUp={(e) => e.stopPropagation()}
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
        {canLinkProfile ? (
          <Link
            to="/user/$username"
            params={{ username: item.username }}
            className="pointer-events-auto inline-block max-w-full truncate font-semibold"
          >
            @{item.username}{item.verified && <VerifiedBadge />}
          </Link>
        ) : (
          <p className="truncate font-semibold">@{item.username}</p>
        )}
        {item.caption && <p className="mt-1 break-words text-sm"><CaptionText text={item.caption}/></p>}
        <Link to="/sound/$soundId" params={{ soundId: item.soundSourceVideoId ?? item.id }} className="pointer-events-auto mt-2 inline-flex max-w-full items-center gap-1.5 text-xs"><span>♪</span><span className="truncate">Original audio · @{item.username}</span></Link>
      </div>
      <Link to="/sound/$soundId" params={{ soundId: item.soundSourceVideoId ?? item.id }} aria-label="Open original sound" className="absolute bottom-24 right-3 z-10 rounded-full border-2 border-white bg-black p-1"><Avatar path={item.avatarPath} name={item.username} className={`h-11 w-11 border border-white ${active && !paused ? "animate-spin" : ""}`} /></Link>
      <div className="absolute bottom-5 right-2 flex w-14 flex-col items-center gap-4 text-white drop-shadow-[0_1px_3px_rgb(0_0_0/0.7)]">
        <div className="relative mb-2">
          {canLinkProfile ? (
            <Link
              to="/user/$username"
              params={{ username: item.username }}
              aria-label={`Open @${item.username} profile`}
              className="block"
            >
              <Avatar
                path={item.avatarPath}
                name={item.username}
                className="h-12 w-12 border-2 border-white text-lg"
              />
            </Link>
          ) : (
            <Avatar
              path={item.avatarPath}
              name={item.username}
              className="h-12 w-12 border-2 border-white text-lg"
            />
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
          onClick={() => !like.isPending && like.mutate(item)}
          aria-pressed={item.liked}
          aria-label="Like"
          className={action}
        >
          <Heart className={cn(icon, item.liked ? "fill-primary text-primary" : "fill-white")} />
          <span data-testid="like-count">{compact(item.likes)}</span>
        </button>
        <button type="button" onClick={() => setCommentsOpen(true)} aria-label="Comments" className={action}>
          <MessageCircle className={cn(icon, "fill-white")} />
          <span data-testid="comment-count">{compact(item.comments)}</span>
        </button>
        <button
          type="button"
          onClick={() => !save.isPending && save.mutate(item)}
          aria-pressed={item.saved}
          aria-label="Save"
          className={action}
        >
          <Bookmark
            className={cn(icon, item.saved ? "fill-yellow-400 text-yellow-400" : "fill-white")}
          />
          <span data-testid="save-count">{compact(item.saves)}</span>
        </button>
        <button type="button" onClick={() => setShareOpen(true)} aria-label="Share" className={action}>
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
      </div>
      <CommentsSheet
        videoId={commentsOpen ? item.id : null}
        userId={userId}
        commentCount={item.comments}
        onClose={() => setCommentsOpen(false)}
      />
      {shareOpen && <ShareSheet item={item} userId={userId} onClose={() => setShareOpen(false)} />}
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
