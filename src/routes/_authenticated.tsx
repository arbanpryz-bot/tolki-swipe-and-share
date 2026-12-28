import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, Outlet, redirect, useNavigate } from "@tanstack/react-router";
import { Compass, Home, Inbox, Plus, User } from "lucide-react";
import { useEffect } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";

import { supabase } from "@/integrations/supabase/client";
import { fetchInbox } from "@/lib/data";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as unknown as SupabaseClient<any, "public", any>;

// The session lives in the browser, so these pages render there only.
export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw redirect({ to: "/signin" });
    return { userId: data.session.user.id };
  },
  component: AppLayout,
});

const tab = "flex flex-col items-center justify-center gap-0.5 text-[11px] text-muted-foreground";

function AppLayout() {
  const { userId } = Route.useRouteContext();
  const navigate = useNavigate();
  const { data: unreadCount = 0 } = useQuery({
    queryKey: ["inbox-unread-count", userId],
    refetchInterval: 8000,
    queryFn: async () => {
      const [items, readResult, conversationsResult] = await Promise.all([
        fetchInbox(userId),
        db.from("inbox_reads").select("followers_read_at, activities_read_at").eq("user_id", userId).maybeSingle(),
        db.from("direct_conversations").select("id").or(`user_low.eq.${userId},user_high.eq.${userId}`),
      ]);
      if (readResult.error) throw readResult.error;
      if (conversationsResult.error) throw conversationsResult.error;
      const followersRead = readResult.data?.followers_read_at ?? "1970-01-01T00:00:00.000Z";
      const activitiesRead = readResult.data?.activities_read_at ?? "1970-01-01T00:00:00.000Z";
      const newFollowers = items.filter((item) => item.text === "started following you" && item.at > followersRead).length;
      const newActivities = items.filter((item) => item.text !== "started following you" && item.at > activitiesRead).length;
      const conversationIds = (conversationsResult.data ?? []).map((row: { id: string }) => row.id);
      if (!conversationIds.length) return newFollowers + newActivities;
      const unreadMessages = await db.from("messages").select("id", { count: "exact", head: true })
        .in("conversation_id", conversationIds).neq("sender_id", userId).is("seen_at", null);
      if (unreadMessages.error) throw unreadMessages.error;
      return newFollowers + newActivities + (unreadMessages.count ?? 0);
    },
  });
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") void navigate({ to: "/", replace: true });
    });
    return () => data.subscription.unsubscribe();
  }, [navigate]);

  return (
    <div className="mx-auto flex h-dvh max-w-md flex-col bg-background">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <Outlet />
      </div>
      <nav className="grid h-14 shrink-0 grid-cols-5 border-t border-border bg-background">
        <Link to="/home" className={tab} activeProps={{ className: "text-foreground" }}>
          <Home className="h-6 w-6" />
          Home
        </Link>
        <Link to="/discover" className={tab} activeProps={{ className: "text-foreground" }}>
          <Compass className="h-6 w-6" />
          Discover
        </Link>
        <Link to="/post" className="flex items-center justify-center" aria-label="Create">
          <span className="grid h-9 w-12 place-items-center rounded-xl bg-primary text-primary-foreground shadow-glow">
            <Plus className="h-6 w-6" strokeWidth={3} />
          </span>
        </Link>
        <Link to="/inbox" className={tab} activeProps={{ className: "text-foreground" }}>
          <span className="relative inline-flex">
            <Inbox className="h-6 w-6" />
            {unreadCount > 0 && <span className="absolute -right-2 -top-1 grid min-h-4 min-w-4 place-items-center rounded-full bg-red-600 px-1 text-[9px] font-bold leading-none text-white">{unreadCount > 99 ? "99+" : unreadCount}</span>}
          </span>
          Inbox
        </Link>
        <Link to="/profile" className={tab} activeProps={{ className: "text-primary" }}>
          <User className="h-6 w-6" />
          Profile
        </Link>
      </nav>
    </div>
  );
}
