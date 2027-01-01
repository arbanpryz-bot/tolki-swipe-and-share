import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, ChevronRight } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { ChangePassword, EditProfile } from "@/components/ProfileDialogs";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import { changeUsername } from "@/lib/account.functions";
import { useProfile } from "@/lib/data";
import { normalizeUsername, usernameError } from "@/lib/username";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({ meta: [
    { title: "Settings — TOLKI" },
    { name: "description", content: "Manage your TOLKI account, privacy and profile." },
    { property: "og:title", content: "Settings — TOLKI" },
    { property: "og:description", content: "Manage your TOLKI account, privacy and profile." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: SettingsPage,
});

function SettingsPage() {
  const { userId } = Route.useRouteContext();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data: profile } = useProfile(userId);
  const [dialog, setDialog] = useState<"username" | "edit" | "password" | null>(null);
  const privacy = useQuery({
    queryKey: ["account-privacy", userId],
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("private_account").eq("id", userId).single();
      if (error) throw error;
      return data.private_account;
    },
  });
  const savePrivacy = useMutation({
    mutationFn: async (privateAccount: boolean) => {
      const { data, error } = await supabase.from("profiles").update({ private_account: privateAccount }).eq("id", userId).select("private_account").single();
      if (error) throw error;
      return data.private_account;
    },
    onSuccess: async (value) => {
      qc.setQueryData(["account-privacy", userId], value);
      await qc.invalidateQueries({ queryKey: ["feed"] });
      await qc.invalidateQueries({ queryKey: ["publicSettings"] });
      toast.success(value ? "Account is private" : "Account is public");
    },
    onError: () => toast.error("Could not save privacy. Try again."),
  });
  const switchAccount = useMutation({
    mutationFn: async () => {
      await qc.cancelQueries();
      const { error } = await supabase.auth.signOut({ scope: "local" });
      if (error) throw error;
      qc.clear();
    },
    onSuccess: () => navigate({ to: "/signin", replace: true }),
    onError: () => toast.error("Could not switch accounts. Try again."),
  });
  const row = "flex min-h-16 w-full items-center justify-between gap-3 border-b border-border py-4 text-left font-medium";
  return (
    <div className="p-4">
      <header className="mb-4 flex items-center gap-3">
        <Link to="/profile" aria-label="Back to profile" className="grid h-10 w-10 place-items-center"><ArrowLeft className="h-5 w-5" /></Link>
        <h1 className="text-xl font-bold">Settings</h1>
      </header>
      <button className={row} disabled={switchAccount.isPending} onClick={() => switchAccount.mutate()}>
        <span>Switch account<span className="mt-1 block text-xs font-normal text-muted-foreground">Sign out and sign in to another account.</span></span><ChevronRight className="h-4 w-4 shrink-0" />
      </button>
      <div className={row}>
        <div className="min-w-0">
          <Label htmlFor="private-account" className="text-base">Public or Private account</Label>
          <p className="mt-1 text-xs font-normal text-muted-foreground">{privacy.data ? "Private · Only followers can see your videos." : "Public · Everyone on TOLKI can see your videos."}</p>
          {privacy.isError && <button onClick={() => void privacy.refetch()} className="mt-1 text-xs text-primary">Could not load privacy. Tap to retry.</button>}
        </div>
        <Switch id="private-account" aria-label="Private account" checked={privacy.data === true} disabled={privacy.data === undefined || savePrivacy.isPending} onCheckedChange={(value) => savePrivacy.mutate(value)} />
      </div>
      <Link to="/about" className={row}><span>About TOLKI</span><ChevronRight className="h-4 w-4" /></Link>
      {([ ["username", "Change username"], ["edit", "Edit profile"], ["password", "Change password"] ] as const).map(([key, label]) => (
        <button key={key} className={row} disabled={!profile} onClick={() => setDialog(key)}><span>{label}</span><ChevronRight className="h-4 w-4" /></button>
      ))}
      {profile && dialog === "edit" && <EditProfile profile={profile} onClose={() => setDialog(null)} />}
      {dialog === "password" && <ChangePassword onClose={() => setDialog(null)} />}
      {profile && dialog === "username" && <UsernameDialog username={profile.username} onClose={() => setDialog(null)} />}
    </div>
  );
}

function UsernameDialog({ username, onClose }: { username: string; onClose: () => void }) {
  const [value, setValue] = useState(username);
  const [error, setError] = useState("");
  const qc = useQueryClient();
  const saveUsername = useServerFn(changeUsername);
  const save = useMutation({
    mutationFn: async () => {
      const name = normalizeUsername(value);
      const invalid = usernameError(name);
      if (invalid) throw new Error(invalid);
      const result = await saveUsername({ data: { username: name } });
      if (!result.ok) throw new Error(result.error);
    },
    onSuccess: () => { toast.success("Username changed"); onClose(); },
    onError: (e) => setError(e.message),
    onSettled: () => qc.invalidateQueries(),
  });
  function submit(e: FormEvent) { e.preventDefault(); setError(""); save.mutate(); }
  return <Dialog open onOpenChange={(open) => !open && onClose()}><DialogContent className="max-w-sm">
    <DialogHeader><DialogTitle>Change username</DialogTitle><DialogDescription>Use your new username the next time you sign in.</DialogDescription></DialogHeader>
    <form onSubmit={submit} className="grid gap-4" noValidate>
      <div className="grid gap-1.5"><Label htmlFor="settings-username">Username</Label><Input id="settings-username" value={value} onChange={(e) => setValue(e.target.value)} maxLength={21} autoCapitalize="none" autoCorrect="off" /></div>
      {error && <p role="alert" className="text-sm text-primary">{error}</p>}
      <Button type="submit" disabled={save.isPending}>{save.isPending ? "Saving…" : "Save username"}</Button>
    </form>
  </DialogContent></Dialog>;
}