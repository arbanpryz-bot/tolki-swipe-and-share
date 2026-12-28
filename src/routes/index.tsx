import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";

import { Logo } from "@/components/Logo";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/")({
  validateSearch: (search: Record<string, unknown>) => ({
    ...(typeof search["owner"] === "string" ? { owner: search["owner"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: "TOLKI — Just Watch" },
      { name: "description", content: "Short videos, full screen. Swipe, like, comment and post on TOLKI." },
      { property: "og:title", content: "TOLKI — Just Watch" },
      { property: "og:description", content: "Short videos, full screen. Swipe, like, comment and post on TOLKI." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Welcome,
});

function Welcome() {
  const navigate = useNavigate();
  const { owner } = Route.useSearch();
  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => {
      if (data.session) {
        if (owner === "tolki2026") void navigate({ to: "/owner", search: { owner }, replace: true });
        else void navigate({ to: "/home", replace: true });
      }
    });
  }, [navigate, owner]);

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center px-8 pb-10">
      <div className="flex flex-1 flex-col items-center justify-center">
        <Logo className="h-28 w-28 text-primary drop-shadow-[0_0_28px_var(--primary)]" />
        <h1 className="mt-4 pl-[0.3em] text-5xl font-bold tracking-[0.3em]">TOLKI</h1>
        <p className="mt-3 pl-[0.35em] tracking-[0.35em] text-muted-foreground">Just Watch</p>
      </div>
      <Link
        to="/signup"
        className="grid h-14 w-full place-items-center rounded-2xl bg-primary text-lg font-semibold text-primary-foreground shadow-glow"
      >
        Get Started
      </Link>
      <Link to="/signin" className="mt-5 text-sm text-muted-foreground">
        I already have an account · <span className="font-semibold text-foreground">Sign In</span>
      </Link>
    </main>
  );
}
