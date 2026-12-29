import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Avatar } from "@/components/Avatar";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { searchPeople, useProfile } from "@/lib/data";
import { OWNER_USERNAME } from "@/lib/username";
import { cn } from "@/lib/utils";

// Signed-out visitors are sent to sign-in by the parent layout.
export const Route = createFileRoute("/_authenticated/owner")({
  head: () => ({ meta: [{ title: "Owner — TOLKI" }, { name: "robots", content: "noindex" }] }),
  component: OwnerPage,
});

function OwnerPage() {
  const { userId } = Route.useRouteContext();
  const me = useProfile(userId);

  if (me.isLoading) {
    return <div className="grid h-full place-items-center text-muted-foreground">Loading…</div>;
  }
  if (me.data?.username !== OWNER_USERNAME) {
    return (
      <div className="grid h-full place-items-center px-8 text-center">
        <h1 className="text-xl font-bold">Access denied</h1>
      </div>
    );
  }
  return <VerifyUsers />;
}

function VerifyUsers() {
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const [term, setTerm] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => setTerm(text.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [text]);

  const people = useQuery({ queryKey: ["people", term], queryFn: () => searchPeople(term) });

  // The database refuses this for every account except the owner.
  const setVerified = useMutation({
    mutationFn: async (person: { id: string; username: string; verified: boolean }) => {
      const { error } = await supabase.rpc("set_user_verified", {
        p_user_id: person.id,
        p_verified: person.verified,
      });
      if (error) throw error;
    },
    onSuccess: (_data, person) => {
      toast.success(`@${person.username} ${person.verified ? "verified" : "unverified"}`);
    },
    onError: (_error, person) => {
      toast.error(`Could not ${person.verified ? "verify" : "unverify"} @${person.username}. Try again.`);
    },
    onSettled: () => qc.invalidateQueries(),
  });

  const users = people.data ?? [];

  return (
    <div className="p-4">
      <h1 className="text-xl font-bold">Owner mode</h1>
      <p className="text-sm text-muted-foreground">Verify or unverify users.</p>
      <div className="relative mt-4">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Search users"
          aria-label="Search users"
          maxLength={60}
          className="h-11 rounded-full bg-secondary pl-10"
        />
      </div>

      {people.isLoading && <p className="py-12 text-center text-sm text-muted-foreground">Loading…</p>}
      {people.isError && (
        <p className="py-12 text-center text-sm text-muted-foreground">
          Could not load users. Check your connection and try again.
        </p>
      )}
      {people.isSuccess && users.length === 0 && (
        <p className="py-12 text-center text-sm text-muted-foreground">No users found.</p>
      )}

      <ul className="mt-4 space-y-4">
        {users.map((p) => {
          const busy = setVerified.isPending && setVerified.variables.id === p.id;
          return (
            <li key={p.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3">
              <Avatar path={p.avatar_path} name={p.display_name || p.username} className="h-12 w-12 text-lg" />
              <div className="min-w-0">
                <p className="flex items-center gap-1 font-semibold">
                  <span className="truncate">{p.display_name || p.username}</span>
                  {p.is_verified && <VerifiedBadge />}
                </p>
                <p className="truncate text-sm text-muted-foreground">
                  @{p.username} · {p.is_verified ? "Verified" : "Not verified"}
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                aria-label={`${p.is_verified ? "Unverify" : "Verify"} @${p.username}`}
                onClick={() =>
                  setVerified.mutate({ id: p.id, username: p.username, verified: !p.is_verified })
                }
                className={cn(
                  "rounded-full px-4 py-1.5 text-sm font-semibold disabled:opacity-50",
                  p.is_verified ? "border border-border" : "bg-primary text-primary-foreground",
                )}
              >
                {p.is_verified ? "Unverify" : "Verify"}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
