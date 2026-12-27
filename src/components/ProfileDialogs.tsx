import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Camera, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Avatar } from "@/components/Avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { changeUsername } from "@/lib/account.functions";
import { uploadMedia, useMediaUrl, type FeedItem, type ProfileRow } from "@/lib/data";
import { normalizeUsername, usernameError } from "@/lib/username";

export function VideoEditor({ item, onClose }: { item: FeedItem; onClose: () => void }) {
  const qc = useQueryClient();
  const url = useMediaUrl("videos", item.storagePath);
  const [caption, setCaption] = useState(item.caption);

  const done = async (message: string) => {
    await qc.invalidateQueries({ queryKey: ["feed"] });
    toast.success(message);
    onClose();
  };
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("videos").update({ caption: caption.trim() }).eq("id", item.id);
      if (error) throw error;
    },
    onSuccess: () => done("Caption saved"),
    onError: () => toast.error("Could not save. Try again."),
  });
  const remove = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("videos").delete().eq("id", item.id);
      if (error) throw error;
      if (item.storagePath) await supabase.storage.from("videos").remove([item.storagePath]);
    },
    onSuccess: () => done("Video deleted"),
    onError: () => toast.error("Could not delete. Try again."),
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92dvh] max-w-sm overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Your video</DialogTitle>
          <DialogDescription>Edit the caption or delete this video.</DialogDescription>
        </DialogHeader>
        {url && <video src={url} controls playsInline loop className="max-h-[45dvh] w-full rounded-lg bg-black" />}
        <Textarea
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          aria-label="Caption"
          maxLength={300}
          rows={3}
        />
        <div className="grid grid-cols-2 gap-2">
          <Button
            variant="secondary"
            disabled={remove.isPending}
            onClick={() => window.confirm("Delete this video?") && remove.mutate()}
          >
            <Trash2 /> Delete
          </Button>
          <Button disabled={save.isPending} onClick={() => save.mutate()}>
            Save caption
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function EditProfile({ profile, onClose }: { profile: ProfileRow; onClose: () => void }) {
  const qc = useQueryClient();
  const saveUsername = useServerFn(changeUsername);
  const [displayName, setDisplayName] = useState(profile.display_name);
  const [username, setUsername] = useState(profile.username);
  const [bio, setBio] = useState(profile.bio);
  const [photo, setPhoto] = useState<File | null>(null);
  const [error, setError] = useState("");

  const save = useMutation({
    mutationFn: async () => {
      const name = normalizeUsername(username);
      const invalid = usernameError(name) ?? (displayName.trim() ? null : "Enter a display name");
      if (invalid) throw new Error(invalid);
      if (name !== profile.username) {
        const result = await saveUsername({ data: { username: name } });
        if (!result.ok) throw new Error(result.error);
      }
      const avatarPath = photo ? await uploadMedia("avatars", profile.id, photo) : profile.avatar_path;
      const { error } = await supabase
        .from("profiles")
        .update({ display_name: displayName.trim(), bio: bio.trim(), avatar_path: avatarPath })
        .eq("id", profile.id);
      if (error) throw new Error("Could not save. Try again.");
      if (photo && profile.avatar_path) await supabase.storage.from("avatars").remove([profile.avatar_path]);
    },
    onSuccess: () => {
      toast.success("Profile updated");
      onClose();
    },
    onError: (e) => setError(e.message),
    // The username may have changed even when a later step failed.
    onSettled: () => qc.invalidateQueries(),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    save.mutate();
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92dvh] max-w-sm overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit Profile</DialogTitle>
          <DialogDescription>Changes show everywhere right away.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4" noValidate>
          <label className="flex cursor-pointer items-center gap-3 text-sm font-semibold text-primary">
            <Avatar path={profile.avatar_path} name={profile.display_name} className="h-16 w-16 text-2xl" />
            <Camera className="h-4 w-4" />
            <span className="min-w-0 truncate">{photo ? photo.name : "Change photo"}</span>
            <input
              type="file"
              accept="image/*"
              aria-label="Profile photo"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f && f.size > 5 * 1024 * 1024) return void toast.error("Photos can be up to 5 MB");
                setPhoto(f ?? null);
              }}
            />
          </label>
          <div className="grid gap-1.5">
            <Label htmlFor="edit-name">Display Name</Label>
            <Input id="edit-name" value={displayName} maxLength={40} onChange={(e) => setDisplayName(e.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="edit-username">Username</Label>
            <Input
              id="edit-username"
              value={username}
              maxLength={21}
              autoCapitalize="none"
              autoCorrect="off"
              onChange={(e) => setUsername(e.target.value)}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="edit-bio">Bio</Label>
            <Textarea id="edit-bio" value={bio} maxLength={160} rows={3} onChange={(e) => setBio(e.target.value)} />
          </div>
          {error && (
            <p role="alert" className="text-sm text-primary">
              {error}
            </p>
          )}
          <Button type="submit" disabled={save.isPending} className="h-11 font-semibold">
            {save.isPending ? "Saving…" : "Save"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ChangePassword({ onClose }: { onClose: () => void }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!current) return setError("Enter your current password");
    if (next.length < 6) return setError("New password must be at least 6 characters");
    setBusy(true);
    setError("");
    const { data } = await supabase.auth.getUser();
    const email = data.user?.email;
    // Confirm the current password before changing it.
    const check = email
      ? await supabase.auth.signInWithPassword({ email, password: current })
      : { error: new Error("no session") };
    if (check.error) {
      setBusy(false);
      return setError("Current password is wrong");
    }
    const { error } = await supabase.auth.updateUser({ password: next, current_password: current });
    setBusy(false);
    if (error) return setError("Could not change password. Try a different one.");
    toast.success("Password changed");
    onClose();
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Change Password</DialogTitle>
          <DialogDescription>Enter your current password, then a new one.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4" noValidate>
          <div className="grid gap-1.5">
            <Label htmlFor="pw-current">Current Password</Label>
            <Input id="pw-current" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="pw-new">New Password</Label>
            <Input id="pw-new" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
          </div>
          {error && (
            <p role="alert" className="text-sm text-primary">
              {error}
            </p>
          )}
          <Button type="submit" disabled={busy} className="h-11 font-semibold">
            {busy ? "Saving…" : "Change Password"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
