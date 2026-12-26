import { createFileRoute, Link, Outlet, redirect, useNavigate } from "@tanstack/react-router";
import { Compass, Home, Inbox, Plus, User } from "lucide-react";
import { useEffect } from "react";

import { supabase } from "@/integrations/supabase/client";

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
  const navigate = useNavigate();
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
          <Inbox className="h-6 w-6" />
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
