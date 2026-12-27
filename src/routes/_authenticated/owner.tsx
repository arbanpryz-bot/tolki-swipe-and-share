import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Crown, ShieldCheck, ShieldOff, Trash2, RotateCcw, Users, Video } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { Input } from "@/components/ui/input";
import { enterOwnerMode, loadOwnerOverview, ownerModerate } from "@/lib/owner.functions";

export const Route = createFileRoute("/_authenticated/owner")({
  head: () => ({ meta: [{ title: "Owner Mode — TOLKI" }] }),
  component: OwnerPage,
});

function OwnerPage() {
  const qc = useQueryClient();
  const [code, setCode] = useState("");
  const [tab, setTab] = useState<"users" | "videos">("users");
  const [verified, setVerified] = useState(false);
  const data = useQuery({ queryKey: ["owner-overview"], queryFn: () => loadOwnerOverview(), enabled: verified });
  const enter = useMutation({
    mutationFn: () => enterOwnerMode({ data: { code } }),
    onSuccess: (result) => {
      if (!result.ok) return toast.error(result.error);
      setVerified(true);
      setCode("");
      toast.success("Owner mode enabled");
    },
    onError: () => toast.error("Owner verification failed"),
  });
  const moderate = useMutation({
    mutationFn: (args: { action: "verify" | "ban" | "remove-video"; targetId: string; value: boolean }) =>
      ownerModerate({ data: args }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["owner-overview"] });
      toast.success("Changes saved");
    },
    onError: () => toast.error("Could not apply moderation action"),
  });

  return (
    <main className="min-h-full bg-black p-4 text-white">
      <header className="mb-6 flex items-center justify-between">
        <div><p className="text-xs font-bold tracking-[.25em] text-red-500">TOLKI</p><h1 className="text-2xl font-black">OWNER MODE</h1></div>
        <Crown className="h-8 w-8 text-red-500" />
      </header>
      {!verified ? (
        <form className="grid gap-3 rounded-2xl border border-red-900 bg-zinc-950 p-4" onSubmit={(e) => { e.preventDefault(); enter.mutate(); }}>
          <p className="text-sm text-zinc-300">Enter your private owner code to open the moderation dashboard.</p>
          <Input type="password" autoComplete="current-password" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Owner code" className="border-zinc-700 bg-zinc-900" />
          <Button disabled={!code || enter.isPending} className="bg-red-600 text-white hover:bg-red-700">{enter.isPending ? "Checking…" : "Verify owner"}</Button>
          <Link to="/profile" className="text-center text-sm text-zinc-500">Back to profile</Link>
        </form>
      ) : (
        <>
          <div className="mb-4 grid grid-cols-2 gap-2">
            <Button onClick={() => setTab("users")} variant={tab === "users" ? "default" : "secondary"} className={tab === "users" ? "bg-red-600" : ""}><Users className="mr-2 h-4 w-4" />Users</Button>
            <Button onClick={() => setTab("videos")} variant={tab === "videos" ? "default" : "secondary"} className={tab === "videos" ? "bg-red-600" : ""}><Video className="mr-2 h-4 w-4" />Videos</Button>
          </div>
          {data.isLoading && <p className="py-10 text-center text-zinc-400">Loading dashboard…</p>}
          {data.isError && <p className="py-10 text-center text-red-400">Owner session expired. Refresh and verify again.</p>}
          {tab === "users" && data.data?.users.map((user: any) => (
            <article key={user.id} className="mb-2 flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950 p-3">
              <div className="min-w-0"><p className="inline-flex items-center gap-1 truncate font-semibold">@{user.username}{user.is_verified && <VerifiedBadge />}</p><p className="text-xs text-zinc-500">{user.is_banned ? "Banned" : user.is_verified ? "Verified" : "Standard user"}</p></div>
              <div className="flex shrink-0 gap-1">
                <Button size="icon" variant="secondary" aria-label="Verify or unverify user" onClick={() => moderate.mutate({ action: "verify", targetId: user.id, value: !user.is_verified })}><ShieldCheck className={user.is_verified ? "text-green-400" : ""} /></Button>
                <Button size="icon" variant="secondary" aria-label="Ban or unban user" onClick={() => moderate.mutate({ action: "ban", targetId: user.id, value: !user.is_banned })}><ShieldOff className={user.is_banned ? "text-red-500" : ""} /></Button>
              </div>
            </article>
          ))}
          {tab === "videos" && data.data?.videos.map((video: any) => (
            <article key={video.id} className="mb-2 flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950 p-3">
              <div className="min-w-0"><p className="truncate font-semibold">{video.profiles?.username ? "@" + video.profiles.username : "TOLKI video"}</p><p className="truncate text-xs text-zinc-500">{video.caption || "No caption"}</p><p className="text-xs text-zinc-600">{video.removed_at ? "Removed" : "Public"}</p></div>
              <Button size="icon" variant="secondary" aria-label="Remove or restore video" onClick={() => moderate.mutate({ action: "remove-video", targetId: video.id, value: !video.removed_at })}>{video.removed_at ? <RotateCcw /> : <Trash2 className="text-red-500" />}</Button>
            </article>
          ))}
        </>
      )}
    </main>
  );
}
