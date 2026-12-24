import { createFileRoute } from "@tanstack/react-router";

import { AuthForm } from "@/components/AuthForm";

export const Route = createFileRoute("/signup")({
  head: () => ({
    meta: [
      { title: "Sign Up — TOLKI" },
      { name: "description", content: "Create your TOLKI account with just a username and password." },
      { property: "og:title", content: "Sign Up — TOLKI" },
      { property: "og:description", content: "Create your TOLKI account with just a username and password." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => <AuthForm mode="signup" />,
});
