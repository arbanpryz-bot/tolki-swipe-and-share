import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Upload } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { uploadMedia } from "@/lib/data";

export const Route = createFileRoute("/_authenticated/post")({
  validateSearch: (search: Record<string, unknown>) => ({ sound: typeof search["sound"] === "string" ? search["sound"] : undefined }),
  head: () => ({ meta: [{ title: "Post — TOLKI" }] }),
  component: PostPage,
});

const MAX_BYTES = 50 * 1024 * 1024;

function PostPage() {
  const { userId } = Route.useRouteContext();
  const { sound } = Route.useSearch();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [caption, setCaption] = useState("");

  useEffect(() => {
    if (!file) return setPreview(null);
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function pick(picked: File | undefined) {
    if (!picked) return;
    if (!picked.type.startsWith("video/")) return void toast.error("Choose a video file");
    if (picked.size > MAX_BYTES) return void toast.error("Videos can be up to 50 MB");
    setFile(picked);
  }

  const post = useMutation({
    mutationFn: async () => {
      if (!file) return;
      const path = await uploadMedia("videos", userId, file);
      const { error } = await supabase
        .from("videos")
        .insert({ user_id: userId, storage_path: path, caption: caption.trim(), sound_source_video_id: sound ?? null } as any);
      if (error) {
        await supabase.storage.from("videos").remove([path]);
        throw error;
      }
    },
    onSuccess: async () => {
      await qc.invalidateQueries();
      toast.success("Posted");
      await navigate({ to: "/profile" });
    },
    onError: () => toast.error("Upload failed. Try again."),
  });

  return (
    <div className="flex min-h-full flex-col gap-4 p-4">
      <h1 className="text-2xl font-bold">New post</h1>
      {sound && <p className="rounded-lg border border-red-900 bg-red-950/30 p-3 text-sm text-red-400">♪ Original sound attached</p>}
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
      <Textarea
        value={caption}
        onChange={(e) => setCaption(e.target.value)}
        placeholder="Write a caption…"
        aria-label="Caption"
        maxLength={300}
        rows={3}
      />
      <Button
        onClick={() => post.mutate()}
        disabled={!file || post.isPending}
        className="h-12 text-base font-semibold shadow-glow"
      >
        {post.isPending ? "Posting…" : "Post"}
      </Button>
    </div>
  );
}
