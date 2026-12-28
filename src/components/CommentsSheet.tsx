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
  const [replyParent, setReplyParent] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());

  const { data: comments = [], isLoading, isError, error } = useQuery({
    queryKey: ["comments", videoId],
    enabled: !!videoId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("comments")
        .select("id, body, user_id, parent_comment_id, updated_at, created_at")
        .eq("video_id", videoId ?? "")
        .order("created_at")
        .order("id");
      if (error) throw error;
      const rows = data ?? [];
      if (!rows.length) return [];
      const userIds = [...new Set(rows.map((row) => row.user_id))];
      const commentIds = rows.map((row) => row.id);
      const [profileResult, likesResult] = await Promise.all([
        supabase.from("profiles").select("id, username, avatar_path, is_verified").in("id", userIds),
        supabase.from("comment_likes").select("comment_id, user_id").in("comment_id", commentIds),
      ]);
      if (profileResult.error) throw profileResult.error;
      if (likesResult.error) throw likesResult.error;
      const profiles = new Map((profileResult.data ?? []).map((profile) => [profile.id, profile]));
      const likes = new Map<string, Array<{ user_id: string }>>();
      for (const like of likesResult.data ?? []) {
        const current = likes.get(like.comment_id) ?? [];
        current.push({ user_id: like.user_id });
        likes.set(like.comment_id, current);
      }
      return rows.map((row) => ({
        ...row,
        profiles: profiles.get(row.user_id) ?? null,
        comment_likes: likes.get(row.id) ?? [],
      }));
    },
  });

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["comments", videoId] });
    void qc.invalidateQueries({ queryKey: ["feed"] });
  };
  const onError = () => toast.error("Something went wrong. Try again.");

  const save = useMutation({
    mutationFn: async ({ body, parentId }: { body: string; parentId: string | null }) => {
      if (editing) {
        const { error } = await supabase
          .from("comments")
          .update({ body, updated_at: new Date().toISOString() })
          .eq("id", editing);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("comments").insert({
          video_id: videoId ?? "",
          user_id: userId,
          body,
          parent_comment_id: parentId,
        });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      setText("");
      setEditing(null);
      setReplyParent(null);
      if (replyParent) setExpanded((old) => new Set(old).add(replyParent));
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
    if (body && !save.isPending) save.mutate({ body, parentId: replyParent });
  }

  function close() {
    setText("");
    setEditing(null);
    setReplyParent(null);
    onClose();
  }

  function renderComment(c: (typeof comments)[number], depth = 0) {
    const name = c.profiles?.username ?? "user";
    const liked = c.comment_likes.some((l) => l.user_id === userId);
    const replies = comments.filter((item) => item.parent_comment_id === c.id);
    const isExpanded = expanded.has(c.id);
    return (
      <li key={c.id} className={cn("flex gap-3", depth > 0 && "ml-5 border-l-2 border-sky-400 pl-3")}>
        <Avatar path={c.profiles?.avatar_path} name={name} className="h-9 w-9 shrink-0 text-sm" />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1 text-xs text-muted-foreground">
            @{name}
            {c.profiles?.is_verified && <VerifiedBadge className="h-3.5 w-3.5" />}
            {c.updated_at && " · edited"} · {new Date(c.created_at).toLocaleString()}
          </p>
          <p className="break-words text-sm">{c.body}</p>
          <div className="mt-1 flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
            <button
              type="button"
              onClick={() => {
                setEditing(null);
                setReplyParent(c.id);
                setText("");
              }}
            >
              Reply
            </button>
            {replies.length > 0 && (
              <button
                type="button"
                className="font-semibold text-sky-400"
                onClick={() => setExpanded((old) => {
                  const next = new Set(old);
                  if (next.has(c.id)) next.delete(c.id);
                  else next.add(c.id);
                  return next;
                })}
              >
                {isExpanded ? "Hide replies" : `See replies (${replies.length})`}
              </button>
            )}
            {c.user_id === userId && (
              <>
                <button
                  type="button"
                  className="flex items-center gap-1"
                  onClick={() => {
                    setReplyParent(null);
                    setEditing(c.id);
                    setText(c.body);
                  }}
                >
                  <Pencil className="h-3 w-3" /> Edit
                </button>
                <button
                  type="button"
                  className="flex items-center gap-1"
                  onClick={() => window.confirm("Delete this comment and its replies?") && remove.mutate(c.id)}
                >
                  <Trash2 className="h-3 w-3" /> Delete
                </button>
              </>
            )}
          </div>
          {isExpanded && replies.length > 0 && (
            <ul className="mt-3 space-y-3">{replies.map((reply) => renderComment(reply, depth + 1))}</ul>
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
  }

  const roots = comments.filter((comment) => !comment.parent_comment_id);

  return (
    <Drawer open={!!videoId} onOpenChange={(open) => !open && close()} shouldScaleBackground={false}>
      <DrawerContent className="mx-auto h-[70dvh] max-w-md border-border bg-card">
        <DrawerTitle className="py-3 text-center text-sm font-semibold">
          {compact(comments.length)} {comments.length === 1 ? "comment" : "comments"}
        </DrawerTitle>
        <DrawerDescription className="sr-only">Comments and replies on this video</DrawerDescription>
        <ul className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-2">
          {isLoading && (
            <li className="grid place-items-center py-8"><div className="tolki-loader" role="status" aria-label="Loading comments" /></li>
          )}
          {!isLoading && isError && (\n            <li className="pt-10 text-center text-sm text-red-400">Could not load comments: {error instanceof Error ? error.message : "Please try again."}</li>\n          )}\n          {!isLoading && !isError && roots.length === 0 && (
            <li className="pt-10 text-center text-sm text-muted-foreground">No comments yet. Be the first.</li>
          )}
          {roots.map((comment) => renderComment(comment))}
        </ul>
        <form onSubmit={submit} className="border-t border-border p-3">
          {(editing || replyParent) && (
            <div className="mb-2 flex items-center justify-between text-xs text-sky-400">
              <span>{editing ? "Editing comment" : `Replying to @${comments.find((c) => c.id === replyParent)?.profiles?.username ?? "user"}`}</span>
              <button type="button" onClick={() => { setEditing(null); setReplyParent(null); setText(""); }} className="flex items-center gap-1 text-muted-foreground">
                <X className="h-3 w-3" /> Cancel
              </button>
            </div>
          )}
          <div className="flex gap-2">
            <Input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={editing ? "Edit your comment…" : replyParent ? "Write a reply…" : "Add a comment…"}
              aria-label={editing ? "Edit comment" : replyParent ? "Write a reply" : "Add a comment"}
              maxLength={500}
              className="h-11 rounded-full bg-secondary"
            />
            <button
              type="submit"
              aria-label={editing ? "Save comment" : replyParent ? "Post reply" : "Post comment"}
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
