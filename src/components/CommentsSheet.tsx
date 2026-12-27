import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Heart, Pencil, Send, Trash2, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Avatar } from "@/components/Avatar";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { compact } from "@/lib/data";
import { cn } from "@/lib/utils";

type Props = { videoId: string | null; userId: string; onClose: () => void };

export function CommentsSheet({ videoId, userId, onClose }: Props) {
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const [editing, setEditing] = useState<string | null>(null);

  const { data: comments = [], isLoading } = useQuery({
    queryKey: ["comments", videoId],
    enabled: !!videoId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("comments")
        .select("id, body, user_id, updated_at, profiles!comments_user_id_fkey(username, avatar_path, is_verified), comment_likes(user_id)")
        .eq("video_id", videoId ?? "")
        .order("created_at")
        .order("id")
        .limit(200);
      if (error) throw error;
      return data;
    },
  });

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["comments", videoId] });
    void qc.invalidateQueries({ queryKey: ["feed"] });
  };
  const onError = () => toast.error("Something went wrong. Try again.");

  const save = useMutation({
    mutationFn: async (body: string) => {
      const { error } = editing
        ? await supabase
            .from("comments")
            .update({ body, updated_at: new Date().toISOString() })
            .eq("id", editing)
        : await supabase.from("comments").insert({ video_id: videoId ?? "", user_id: userId, body });
      if (error) throw error;
    },
    onSuccess: () => {
      setText("");
      setEditing(null);
      refresh();
    },
    onError,
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("comments").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: refresh,
    onError,
  });

  const like = useMutation({
    mutationFn: async ({ id, liked }: { id: string; liked: boolean }) => {
      const { error } = liked
        ? await supabase.from("comment_likes").delete().eq("comment_id", id).eq("user_id", userId)
        : await supabase.from("comment_likes").insert({ comment_id: id, user_id: userId });
      if (error) throw error;
    },
    onSuccess: refresh,
    onError,
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const body = text.trim();
    if (body && !save.isPending) save.mutate(body);
  }

  function close() {
    setText("");
    setEditing(null);
    onClose();
  }

  return (
    <Drawer open={!!videoId} onOpenChange={(open) => !open && close()} shouldScaleBackground={false}>
      <DrawerContent className="mx-auto h-[70dvh] max-w-md border-border bg-card">
        <DrawerTitle className="py-3 text-center text-sm font-semibold">
          {compact(comments.length)} {comments.length === 1 ? "comment" : "comments"}
        </DrawerTitle>
        <DrawerDescription className="sr-only">Comments on this video</DrawerDescription>
        <ul className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-2">
          {!isLoading && comments.length === 0 && (
            <li className="pt-10 text-center text-sm text-muted-foreground">
              No comments yet. Be the first.
            </li>
          )}
          {comments.map((c) => {
            const name = c.profiles?.username ?? "user";
            const liked = c.comment_likes.some((l) => l.user_id === userId);
            return (
              <li key={c.id} className="flex gap-3">
                <Avatar path={c.profiles?.avatar_path} name={name} className="h-9 w-9 text-sm" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-muted-foreground">
                    @{name}{c.profiles?.is_verified && <VerifiedBadge className="ml-1 inline-block h-3.5 w-3.5 text-sky-400" />}
                    {c.updated_at && " · edited"}
                  </p>
                  <p className="break-words text-sm">{c.body}</p>
                  {c.user_id === userId && (
                    <div className="mt-1 flex gap-4 text-xs text-muted-foreground">
                      <button
                        type="button"
                        className="flex items-center gap-1"
                        onClick={() => {
                          setEditing(c.id);
                          setText(c.body);
                        }}
                      >
                        <Pencil className="h-3 w-3" /> Edit
                      </button>
                      <button
                        type="button"
                        className="flex items-center gap-1"
                        onClick={() => window.confirm("Delete this comment?") && remove.mutate(c.id)}
                      >
                        <Trash2 className="h-3 w-3" /> Delete
                      </button>
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  aria-label={liked ? "Unlike comment" : "Like comment"}
                  aria-pressed={liked}
                  disabled={like.isPending}
                  onClick={() => like.mutate({ id: c.id, liked })}
                  className="flex shrink-0 flex-col items-center text-xs text-muted-foreground"
                >
                  <Heart className={cn("h-5 w-5", liked && "fill-primary text-primary")} />
                  {compact(c.comment_likes.length)}
                </button>
              </li>
            );
          })}
        </ul>
        <form onSubmit={submit} className="border-t border-border p-3">
          {editing && (
            <button
              type="button"
              onClick={() => {
                setEditing(null);
                setText("");
              }}
              className="mb-2 flex items-center gap-1 text-xs text-muted-foreground"
            >
              <X className="h-3 w-3" /> Cancel editing
            </button>
          )}
          <div className="flex gap-2">
            <Input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Add a comment…"
              aria-label={editing ? "Edit comment" : "Add a comment"}
              maxLength={500}
              className="h-11 rounded-full bg-secondary"
            />
            <button
              type="submit"
              aria-label={editing ? "Save comment" : "Post comment"}
              disabled={!text.trim() || save.isPending}
              className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground disabled:opacity-40"
            >
              <Send className="h-5 w-5" />
            </button>
          </div>
        </form>
      </DrawerContent>
    </Drawer>
  );
}
