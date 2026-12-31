import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Music, Upload, X } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { fetchFeed, isUuid, soundName } from "@/lib/data";
import { prepareVideo, startPost, usePosting } from "@/lib/posting";

type PostSearch = { sound?: string };

export const Route = createFileRoute("/_authenticated/post")({
  validateSearch: (search: Record<string, unknown>): PostSearch => ({
    ...(typeof search["sound"] === "string" && search["sound"] ? { sound: search["sound"] } : {}),
  }),
  head: () => ({ meta: [{ title: "Post — TOLKI" }] }),
  component: PostPage,
});

const MAX_BYTES = 50 * 1024 * 1024;

function PostPage() {
  const { userId } = Route.useRouteContext();
  const { sound } = Route.useSearch();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const posting = usePosting();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [caption, setCaption] = useState("");

  // The sound picked with "Use sound".
  const picked = useQuery({
    queryKey: ["feed", userId, "one", sound],
    enabled: !!sound && isUuid(sound),
    queryFn: () => fetchFeed(userId, sound ? { id: sound } : {}),
  });
  const soundVideo = picked.data?.[0];

  useEffect(() => {
    if (!file) return setPreview(null);
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function pick(chosen: File | undefined) {
    if (!chosen) return;
    if (!chosen.type.startsWith("video/")) return void toast.error("Choose a video file");
    if (chosen.size > MAX_BYTES) return void toast.error("Videos can be up to 50 MB");
    setFile(chosen);
    // Compressing starts now, so tapping Post is quick.
    prepareVideo(chosen);
  }

  // Posting carries on in the background while the person watches For You.
  function post() {
    const started = startPost({
      userId,
      caption: caption.trim(),
      soundId: soundVideo?.soundId ?? null,
      onPosted: () => void qc.invalidateQueries(),
    });
    if (started) void navigate({ to: "/home", search: {} });
  }

  const busy = posting.status === "posting";

  return (
    <div className="flex min-h-full flex-col gap-4 p-4">
      <h1 className="text-2xl font-bold">New post</h1>
      <label className="relative grid aspect-[9/14] w-full cursor-pointer place-items-center overflow-hidden rounded-2xl border border-dashed border-input bg-card">
        {preview ? (
          <video src={preview} controls playsInline loop className="h-full w-full object-contain" />
        ) : (
          <span className="flex flex-col items-center gap-2 text-muted-foreground">
            <Upload className="h-10 w-10 text-primary" />
            Upload video
          </span>
        )}
        <input
          type="file"
          accept="video/*"
          aria-label="Upload video"
          className="sr-only"
          onChange={(e) => pick(e.target.files?.[0])}
        />
      </label>
      {preview && (
        <label className="self-start text-sm font-semibold text-primary">
          Choose another video
          <input
            type="file"
            accept="video/*"
            className="sr-only"
            onChange={(e) => pick(e.target.files?.[0])}
          />
        </label>
      )}
      {soundVideo && (
        <div
          data-testid="selected-sound"
          className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 rounded-md bg-card px-3 py-2 text-sm"
        >
          <Music className="h-4 w-4 text-primary" />
          <span className="truncate">{soundName(soundVideo.soundOwner)}</span>
          <Link to="/post" search={{}} aria-label="Remove sound" className="grid h-7 w-7 place-items-center">
            <X className="h-4 w-4" />
          </Link>
        </div>
      )}
      <Textarea
        value={caption}
        onChange={(e) => setCaption(e.target.value)}
        placeholder="Write a caption…"
        aria-label="Caption"
        maxLength={300}
        rows={3}
      />
      <Button onClick={post} disabled={!file || busy} className="h-12 text-base font-semibold shadow-glow">
        {busy ? "Still posting your last video…" : "Post"}
      </Button>
    </div>
  );
}
