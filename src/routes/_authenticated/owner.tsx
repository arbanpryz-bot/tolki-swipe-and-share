import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Crown, ShieldCheck, ShieldOff, Trash2, RotateCcw, Users, Video } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { LoadingIndicator } from "@/components/LoadingIndicator";
import { Button } from "@/components/ui/button";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { loadOwnerOverview, ownerModerate } from "@/lib/owner.functions";

type OwnerSearch = { owner?: string };

export const Route = createFileRoute("/_authenticated/owner")({
  validateSearch: (search: Record<string, unknown>): OwnerSearch => ({
    ...(typeof search["owner"] === "string" ? { owner: search["owner"] } : {}),
  }),
  head: () => ({ meta: [{ title: "Owner Mode — TOLKI" }] }),
  component: OwnerPage,
});

function getErrorMessage(error: unknown): string {
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message.length > 0) return message;
  }
  if (error instanceof Error) return error.message;
  return typeof error === "string" ? error : "Unknown error";
}

function OwnerPage() {
  const { owner } = Route.useSearch();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const allowed = owner === "tolki2026";
  const [tab, setTab] = useState<"users" | "videos">("users");
  const data = useQuery({
    queryKey: ["owner-overview"],
    queryFn: () => loadOwnerOverview({ data: {} }),
    enabled: allowed,
  });
  useEffect(() => {
    if (!allowed) void navigate({ to: "/home", replace: true });
  }, [allowed, navigate]);

  const moderate = useMutation({
    mutationFn: (args: { action: "verify" | "ban" | "remove-video"; targetId: string; value: boolean }) =>
      ownerModerate({ data: args }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["owner-overview"] });
      toast.success("Changes saved");
    },
    onError: (error) => toast.error(`Moderation failed: ${getErrorMessage(error)}`),
  });

  const usernameById = new Map((data.data?.users ?? []).map((user) => [user.id, user.username]));

  if (!allowed) return null;

  return (
    <main className="min-h-full bg-black p-4 text-white">
      <header className="mb-6 flex items-center justify-between">
        <div><p className="text-xs font-bold tracking-[.25em] text-red-500">TOLKI</p><h1 className="text-2xl font-black">OWNER MODE</h1></div>
        <Crown className="h-8 w-8 text-red-500" />
      </header>
      <div className="mb-4 grid grid-cols-2 gap-2">
        <Button onClick={() => setTab("users")} variant={tab === "users" ? "default" : "secondary"} className={tab === "users" ? "bg-red-600" : ""}><Users className="mr-2 h-4 w-4" />Users</Button>
        <Button onClick={() => setTab("videos")} variant={tab === "videos" ? "default" : "secondary"} className={tab === "videos" ? "bg-red-600" : ""}><Video className="mr-2 h-4 w-4" />Videos</Button>
      </div>
      {moderate.isError && <p role="alert" className="mb-4 break-words rounded-lg border border-red-800 bg-red-950 p-3 text-sm text-red-300">Moderation failed: {getErrorMessage(moderate.error)}</p>}
      {data.isLoading && <LoadingIndicator label="Loading owner dashboard" />}
      {data.isError && <p className="py-10 break-words text-center text-red-400">Owner dashboard failed: Error {String((data.error as { status?: number; statusCode?: number; code?: string } | null)?.status ?? (data.error as { statusCode?: number; code?: string } | null)?.statusCode ?? (data.error as { code?: string } | null)?.code ?? 500)} — {getErrorMessage(data.error)}</p>}
      {tab === "users" && data.data?.users.map((user) => (
        <article key={user.id} className="mb-2 flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950 p-3">
          <div className="min-w-0"><p className="inline-flex items-center gap-1 truncate font-semibold">@{user.username}{user.is_verified && <VerifiedBadge />}</p><p className="text-xs text-zinc-500">{user.is_banned ? "Banned" : user.is_verified ? "Verified" : "Standard user"}</p></div>
          <div className="flex shrink-0 gap-1">
            <Button size="icon" variant="secondary" aria-label="Verify or unverify user" onClick={() => moderate.mutate({ action: "verify", targetId: user.id, value: !user.is_verified })}><ShieldCheck className={user.is_verified ? "text-green-400" : ""} /></Button>
            <Button size="icon" variant="secondary" aria-label="Ban or unban user" onClick={() => moderate.mutate({ action: "ban", targetId: user.id, value: !user.is_banned })}><ShieldOff className={user.is_banned ? "text-red-500" : ""} /></Button>
          </div>
        </article>
      ))}
      {tab === "videos" && data.data?.videos.map((video) => (
        <article key={video.id} className="mb-2 flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950 p-3">
          <div className="min-w-0"><p className="truncate font-semibold">{usernameById.get(video.user_id) ? "@" + usernameById.get(video.user_id) : "TOLKI video"}</p><p className="truncate text-xs text-zinc-500">{video.caption || "No caption"}</p><p className="text-xs text-zinc-600">{video.removed_at ? "Removed" : "Public"}</p></div>
          <Button size="icon" variant="secondary" aria-label="Remove or restore video" onClick={() => moderate.mutate({ action: "remove-video", targetId: video.id, value: !video.removed_at })}>{video.removed_at ? <RotateCcw /> : <Trash2 className="text-red-500" />}</Button>
        </article>
      ))}
      <Link to="/home" className="mt-6 block text-center text-sm text-zinc-500">Back to TOLKI</Link>
    </main>
  );
}
