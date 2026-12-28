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

type Props = { videoId: string | null; userId: string; commentCount: number; onClose: () => void };

export function CommentsSheet({ videoId, userId, commentCount, onClose }: Props) {
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [replyParent, setReplyParent] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());

  const { data: comments = [], isLoading, isError, error } = useQuery({
    queryKey: ["comments", videoId],
    enabled: !!videoId,
    queryFn: async () => {
      // Keep the core read compatible with the original comments schema.
      // parent_comment_id was added later and must not block existing comments.
      const { data: rows, error: commentsError } = await supabase
        .from("comments")
        .select("id, video_id, body, user_id, updated_at, created_at")
        .eq("video_id", videoId!)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true });
      if (commentsError) {
        console.error("[TOLKI comments] comments query failed", {
          videoId, message: commentsError.message, code: commentsError.code,
          details: commentsError.details, hint: commentsError.hint, error: commentsError,
        });
        throw commentsError;
      }
      const baseRows = rows ?? [];
      if (!baseRows.length) return [];

      // Replies are optional for older deployments; failure here must not hide comments.
      let parentById = new Map<string, string | null>();
      const { data: replyRows, error: replyError } = await supabase
        .from("comments")
        .select("id, parent_comment_id")
        .eq("video_id", videoId!);
      if (replyError) {
        console.error("[TOLKI comments] optional reply lookup failed", {
          videoId, message: replyError.message, code: replyError.code,
          details: replyError.details, hint: replyError.hint,
        });
      } else {
        parentById = new Map((replyRows ?? []).map((row) => [row.id, row.parent_comment_id ?? null]));
      }

      const userIds = [...new Set(baseRows.map((row) => row.user_id))];
      const commentIds = baseRows.map((row) => row.id);
      const [profileResult, likesResult] = await Promise.all([
        supabase.from("profiles").select("id, username, avatar_path, is_verified").in("id", userIds),
        supabase.from("comment_likes").select("comment_id, user_id").in("comment_id", commentIds),
      ]);
      if (profileResult.error) {
        console.error("[TOLKI comments] profile lookup failed", {
          videoId, message: profileResult.error.message, code: profileResult.error.code,
          details: profileResult.error.details, hint: profileResult.error.hint,
        });
      }
      if (likesResult.error) {
        console.error("[TOLKI comments] likes lookup failed", {
          videoId, message: likesResult.error.message, code: likesResult.error.code,
          details: likesResult.error.details, hint: likesResult.error.hint,
        });
      }
      const profiles = new Map((profileResult.data ?? []).map((profile) => [profile.id, profile]));
      const likes = new Map<string, Array<{ user_id: string }>>();
      for (const like of likesResult.data ?? []) {
        const current = likes.get(like.comment_id) ?? [];
        current.push({ user_id: like.user_id });
        likes.set(like.comment_id, current);
      }
      return baseRows.map((row) => ({
        ...row,
        parent_comment_id: parentById.get(row.id) ?? null,
        profiles: profiles.get(row.user_id) ?? null,
        comment_likes: likes.get(row.id) ?? [],
      }));
    },
  });

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["comments", videoId] });
    void qc.invalidateQueries({ queryKey: ["feed"] });
  };
  const onError = (error: unknown) => {
    const detail = error && typeof error === "object"
      ? [("message" in error ? String(error.message) : ""), ("code" in error ? `code ${String(error.code)}` : ""), ("details" in error ? String(error.details ?? "") : ""), ("hint" in error ? String(error.hint ?? "") : "")].filter(Boolean).join(" | ")
      : String(error);
    console.error("[TOLKI comments] database write failed", { videoId, userId, detail, error });
    toast.error(detail || "Could not save comment. Please try again.");
  };

  const save = useMutation({
    mutationFn: async ({ body, parentId }: { body: string; parentId: string | null }) => {
      if (!videoId) throw new Error("Cannot post a comment without a video ID.");
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      const signedInUserId = authData.user?.id;
      if (!signedInUserId) throw new Error("Please sign in again before commenting.");
      if (signedInUserId !== userId) {
        throw new Error("Your account session changed. Refresh TOLKI and try again.");
      }

      if (editing) {
        const { data, error } = await supabase
          .from("comments")
          .update({ body, updated_at: new Date().toISOString() })
          .eq("id", editing)
          .eq("video_id", videoId)
          .eq("user_id", signedInUserId)
          .select("id, video_id, user_id, body, created_at, updated_at, parent_comment_id")
          .single();
        if (error) throw error;
        if (!data) throw new Error("The database did not confirm the comment update.");
        return data;
      }

      const payload = {
        video_id: videoId,
        user_id: signedInUserId,
        body,
        ...(parentId ? { parent_comment_id: parentId } : {}),
      };
      const { data, error } = await supabase
        .from("comments")
        .insert(payload)
        .select("id, video_id, user_id, body, created_at, updated_at, parent_comment_id")
        .single();
      if (error) throw error;
      if (!data?.id) throw new Error("The database did not confirm that your comment was saved.");
      return data;
    },
    onSuccess: (savedComment, variables) => {
      const wasEditing = Boolean(editing);
      setText("");
      setEditing(null);
      setReplyParent(null);
      if (variables.parentId) setExpanded((old) => new Set(old).add(variables.parentId!));

      // Render the database-confirmed comment immediately; profile decoration loads in the background.
      // This keeps the visible list responsive even when profile lookup is slow.
      const confirmedComment = {
        ...savedComment,
        parent_comment_id: savedComment.parent_comment_id ?? null,
        profiles: null,
        comment_likes: [],
      };
      qc.setQueryData([ "comments", videoId ], (old: typeof comments | undefined) => {
        if (!old) return [confirmedComment] as typeof comments;
        const index = old.findIndex((item) => item.id === confirmedComment.id);
        if (index >= 0) return old.map((item) => item.id === confirmedComment.id ? confirmedComment : item);
        return [...old, confirmedComment] as typeof comments;
      });

      if (!wasEditing) {
        qc.setQueriesData<Array<{ id: string; comments: number }>>({ queryKey: ["feed"] }, (old) =>
          old?.map((item) => item.id === videoId ? { ...item, comments: item.comments + 1 } : item),
        );
      }
      toast.success(wasEditing ? "Comment updated" : "Comment posted");

      void supabase.from("profiles")
        .select("id, username, avatar_path, is_verified")
        .eq("id", savedComment.user_id)
        .maybeSingle()
        .then(({ data: profile }) => {
          if (!profile) return;
          qc.setQueryData([ "comments", videoId ], (old: typeof comments | undefined) =>
            old?.map((item) => item.id === savedComment.id ? { ...item, profiles: profile } : item),
          );
        });
      void qc.invalidateQueries({ queryKey: ["comments", videoId] });
      void qc.invalidateQueries({ queryKey: ["feed"] });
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
          {compact(isError ? commentCount : comments.length)} {(isError ? commentCount : comments.length) === 1 ? "comment" : "comments"}
        </DrawerTitle>
        <DrawerDescription className="sr-only">Comments and replies on this video</DrawerDescription>
        <ul className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-2">
          {isLoading && (
            <li className="py-8 text-center text-sm text-muted-foreground" role="status">Loading comments…</li>
          )}
          {!isLoading && isError && (
            <li className="pt-10 text-center text-sm text-red-400">Could not load comments: {error instanceof Error ? error.message : (error && typeof error === "object" && "message" in error ? String(error.message) : "Please try again.")}</li>
          )}
          {!isLoading && !isError && roots.length === 0 && (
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
