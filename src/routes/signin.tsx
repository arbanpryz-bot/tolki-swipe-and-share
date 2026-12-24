import { createFileRoute } from "@tanstack/react-router";

import { AuthForm } from "@/components/AuthForm";

export const Route = createFileRoute("/signin")({
  head: () => ({
    meta: [
      { title: "Sign In — TOLKI" },
      { name: "description", content: "Sign in to TOLKI with your username and password." },
      { property: "og:title", content: "Sign In — TOLKI" },
      { property: "og:description", content: "Sign in to TOLKI with your username and password." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => <AuthForm mode="signin" />,
});
