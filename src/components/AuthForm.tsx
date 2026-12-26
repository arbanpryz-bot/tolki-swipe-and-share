import { Link, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";

import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { normalizeUsername, usernameError, usernameToEmail } from "@/lib/username";

export function AuthForm({ mode }: { mode: "signup" | "signin" }) {
  const signup = mode === "signup";
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // Read straight from the form so values typed before hydration (or by a password
    // manager / autofill) are not wiped when React attaches to the inputs.
    const fd = new FormData(e.currentTarget);
    const name = normalizeUsername(String(fd.get("username") ?? ""));
    const displayName = String(fd.get("displayName") ?? "");
    const password = String(fd.get("password") ?? "");
    const invalid = signup
      ? (usernameError(name) ??
        (displayName.trim() ? null : "Enter a display name") ??
        (password.length < 6 ? "Password must be at least 6 characters" : null))
      : !name || !password
        ? "Enter your username and password"
        : null;
    if (invalid) return setError(invalid);
    setBusy(true);
    setError("");
    const email = usernameToEmail(name);
    if (signup) {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { display_name: displayName.trim() } },
      });
      if (error || !data.session) {
        setBusy(false);
        return setError(
          error?.message.toLowerCase().includes("already")
            ? "That username is taken"
            : error?.message.toLowerCase().includes("password")
              ? "Choose a stronger password"
              : "Could not create your account. Try another username.",
        );
      }
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        setBusy(false);
        return setError("Wrong username or password");
      }
    }
    await navigate({ to: "/home" });
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6 py-10">
      <Link to="/" className="mb-8 flex items-center gap-2 self-start" aria-label="TOLKI">
        <Logo className="h-9 w-9 text-primary" />
        <span className="text-xl font-bold tracking-[0.2em]">TOLKI</span>
      </Link>
      <h1 className="text-3xl font-bold">{signup ? "Create account" : "Welcome back"}</h1>
      <p className="mt-1 text-muted-foreground">
        {signup ? "Pick a username and start watching." : "Sign in with your username."}
      </p>
      <form onSubmit={submit} className="mt-8 flex flex-col gap-4" noValidate>
        <div className="grid gap-1.5">
          <Label htmlFor="username">Username</Label>
          <Input
            id="username"
            name="username"
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="username"
            maxLength={21}
            className="h-12"
          />
        </div>
        {signup && (
          <div className="grid gap-1.5">
            <Label htmlFor="displayName">Display Name</Label>
            <Input
              id="displayName"
              name="displayName"
              autoComplete="name"
              maxLength={40}
              className="h-12"
            />
          </div>
        )}
        <div className="grid gap-1.5">
          <Label htmlFor="password">{signup ? "Create Password" : "Password"}</Label>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete={signup ? "new-password" : "current-password"}
            className="h-12"
          />
        </div>
        {error && (
          <p role="alert" className="text-sm text-primary">
            {error}
          </p>
        )}
        <Button type="submit" disabled={busy} className="mt-2 h-12 text-base font-semibold shadow-glow">
          {busy ? "Please wait…" : signup ? "Sign Up" : "Sign In"}
        </Button>
      </form>
      <p className="mt-6 text-center text-sm text-muted-foreground">
        {signup ? "Already have an account? " : "New to TOLKI? "}
        <Link to={signup ? "/signin" : "/signup"} className="font-semibold text-foreground">
          {signup ? "Sign In" : "Sign Up"}
        </Link>
      </p>
    </main>
  );
}
