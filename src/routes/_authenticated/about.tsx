import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";

export const Route = createFileRoute("/_authenticated/about")({
  head: () => ({ meta: [
    { title: "About TOLKI" },
    { name: "description", content: "TOLKI is a simple place to watch and share short videos." },
    { property: "og:title", content: "About TOLKI" },
    { property: "og:description", content: "Watch, create and share short videos on TOLKI." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: AboutPage,
});

function AboutPage() {
  return <div className="p-4">
    <header className="mb-8 flex items-center gap-3"><Link to="/settings" aria-label="Back to settings" className="grid h-10 w-10 place-items-center"><ArrowLeft className="h-5 w-5" /></Link><h1 className="text-xl font-bold">About TOLKI</h1></header>
    <h2 className="text-3xl font-bold tracking-widest">TOLKI</h2>
    <p className="mt-2 text-primary">Just Watch.</p>
    <p className="mt-6 text-sm leading-relaxed text-muted-foreground">TOLKI is a simple place to watch, create and share short videos. Discover creators, follow your favorites, and share your own moments.</p>
  </div>;
}