import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Camera, KeyRound, LogOut, Pencil, Search, Settings, Trash2, UserRoundPlus } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { toast } from "sonner";

import { Avatar } from "@/components/Avatar";
import { LoadingIndicator } from "@/components/LoadingIndicator";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { VideoThumb } from "@/components/VideoThumb";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { changeUsername, deleteMyAccount } from "@/lib/account.functions";
import {
  compact,
  fetchFeed,
  uploadMedia,
  useMediaUrl,
  useProfile,
  useProfileStats,
  type FeedItem,
  useFeedActions,
  useFollowing,
} from "@/lib/data";
import { normalizeUsername, usernameError } from "@/lib/username";
import { DEFAULT_SETTINGS, useMySettings, useSaveSettings } from "@/lib/settings";
import { cn } from "@/lib/utils";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as unknown as SupabaseClient<any, "public", any>;

type ProfileSearch = { user?: string };

export const Route = createFileRoute("/_authenticated/profile")({
  validateSearch: (search: Record<string, unknown>): ProfileSearch => ({
    ...(typeof search["user"] === "string" && search["user"] ? { user: search["user"] } : {}),
  }),
  head: () => ({ meta: [{ title: "Profile — TOLKI" }] }),
  component: ProfilePage,
});

type Profile = NonNullable<ReturnType<typeof useProfile>["data"]>;
type SavedAccount = { id: string; username: string; display_name: string; avatar_path: string | null; email: string };

function ProfilePage() {
  const { userId } = Route.useRouteContext();
  const { user: viewedUserId } = Route.useSearch();
  const profileId = viewedUserId ?? userId;
  const isOwnProfile = profileId === userId;
  const qc = useQueryClient();
  const { data: profile } = useProfile(profileId);
  const { data: stats } = useProfileStats(profileId);
  const { data: videos = [] } = useQuery({
    queryKey: ["feed", userId, isOwnProfile ? "mine" : "creator", profileId],
    queryFn: () => fetchFeed(userId, isOwnProfile ? { mine: true } : { creatorId: profileId }),
  });
  const { data: followRecord } = useQuery({
    queryKey: ["following-status", userId, profileId],
    enabled: !isOwnProfile,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("follows")
        .select("follower_id")
        .eq("follower_id", userId)
        .eq("following_id", profileId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const { follow } = useFeedActions(userId);
  const blockAccount = useMutation({
    mutationFn: async (targetId: string) => {
      const { error } = await db.from("blocked_accounts").insert({ blocker_id: userId, blocked_id: targetId });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Account blocked");
      void qc.invalidateQueries({ queryKey: ["feed"] });
    },
    onError: () => toast.error("Could not block this account."),
  });
  const { data: saved = [] } = useQuery({
    queryKey: ["feed", userId, "saved"],
    enabled: isOwnProfile,
    queryFn: () => fetchFeed(userId, { saved: true }),
  });
  const [show, setShow] = useState<"mine" | "liked" | "saved">("mine");
  const [connections, setConnections] = useState<"followers" | "following" | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [dialog, setDialog] = useState<"edit" | "password" | null>(null);
  const [openVideo, setOpenVideo] = useState<FeedItem | null>(null);
  const { data: liked = [] } = useQuery({
    queryKey: ["feed", userId, "liked", profileId],
    enabled: isOwnProfile,
    queryFn: () => fetchFeed(userId, { likedBy: profileId }),
  });

  async function logOut() {
    await supabase.auth.signOut();
    qc.clear();
  }

  if (!profile) return <LoadingIndicator label="Loading profile" />;

  if (!isOwnProfile) {
    const isFollowing = !!followRecord;
    return (
      <div className="p-4">
        <header className="flex items-center gap-4">
          <Avatar path={profile.avatar_path} name={profile.display_name} className="h-24 w-24 text-4xl ring-2 ring-primary ring-offset-2 ring-offset-background" />
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-bold">{profile.display_name}</h1>
            <p className="flex items-center gap-1 truncate text-muted-foreground">@{profile.username}{profile.is_verified && <VerifiedBadge />}</p>
            {profile.bio && <p className="mt-1 break-words text-sm">{profile.bio}</p>}
          </div>
        </header>
        <dl className="mt-5 grid grid-cols-3 divide-x divide-border text-center">
          {(["following", "followers", "likes"] as const).map((key) => (
            <div key={key} className="flex flex-col-reverse">
              <dt className="text-xs capitalize text-muted-foreground">{key}</dt>
              <dd className="text-lg font-bold">
                {key === "followers" || key === "following" ? (
                  <button type="button" className="hover:text-sky-400" onClick={() => setConnections(key)}>
                    {stats ? compact(stats[key]) : "–"}
                  </button>
                ) : stats ? compact(stats[key]) : "–"}
              </dd>
            </div>
          ))}
        </dl>
        <Button
          className="mt-5 h-11 w-full font-semibold"
          variant={isFollowing ? "secondary" : "default"}
          disabled={follow.isPending}
          onClick={() =>
            follow.mutate(
              { userId: profileId, following: isFollowing },
              { onSettled: () => qc.invalidateQueries({ queryKey: ["following-status", userId, profileId] }) },
            )
          }
        >
          {isFollowing ? "Following" : "Follow"}
        </Button>
        <Button
          variant="ghost"
          className="mt-2 h-9 w-full text-xs text-muted-foreground"
          disabled={blockAccount.isPending}
          onClick={() => window.confirm(`Block @${profile.username}? You will no longer see their videos.`) && blockAccount.mutate(profileId)}
        >
          Block account
        </Button>
        <h2 className="mt-6 border-b border-border pb-2 text-center text-sm font-semibold">Videos · {videos.length}</h2>
        {videos.length === 0 ? (
          <p className="py-12 text-center text-sm text-muted-foreground">No videos yet.</p>
        ) : (
          <ul className="mt-2 grid grid-cols-3 gap-1">
            {videos.map((v) => <li key={v.id}><VideoThumb item={v} /></li>)}
          </ul>
        )}
        {connections && <ConnectionsDialog profileId={profileId} userId={userId} kind={connections} onClose={() => setConnections(null)} />}
      </div>
    );
  }

  return (
    <div className="p-4">
      <header className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-4">
          <Avatar
            path={profile.avatar_path}
            name={profile.display_name}
            className="h-24 w-24 shrink-0 text-4xl ring-2 ring-primary ring-offset-2 ring-offset-background"
          />
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-bold">{profile.display_name}</h1>
            <p className="flex items-center gap-1 truncate text-muted-foreground">@{profile.username}{profile.is_verified && <VerifiedBadge />}</p>
            {profile.bio && <p className="mt-1 break-words text-sm">{profile.bio}</p>}
          </div>
        </div>
        <button type="button" onClick={() => setSettingsOpen(true)} aria-label="Settings" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-secondary">
          <Settings className="h-5 w-5" />
        </button>
      </header>

      <dl className="mt-5 grid grid-cols-3 divide-x divide-border text-center">
        {(["following", "followers", "likes"] as const).map((key) => (
          <div key={key} className="flex flex-col-reverse">
            <dt className="text-xs capitalize text-muted-foreground">{key}</dt>
            <dd className="text-lg font-bold">{stats ? compact(stats[key]) : "–"}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-5 grid grid-cols-2 gap-2">
        <Button onClick={() => setDialog("edit")} className="col-span-2 h-11 font-semibold">
          <Pencil /> Edit Profile
        </Button>
        <Button variant="secondary" onClick={() => setDialog("password")} className="h-11">
          <KeyRound /> Change Password
        </Button>
        <Button variant="secondary" onClick={logOut} className="h-11">
          <LogOut /> Log Out
        </Button>
      </div>

      <div className="mt-6 grid grid-cols-3 text-sm font-semibold">
        {(["mine", "liked", "saved"] as const).map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={show === key}
            onClick={() => setShow(key)}
            className={cn(
              "border-b-2 pb-2",
              show === key ? "border-sky-400 text-sky-400" : "border-transparent text-muted-foreground",
            )}
          >
            {key === "mine" ? `My Videos · ${videos.length}` : key === "liked" ? `Liked Videos · ${liked.length}` : `Saved Videos · ${saved.length}`}
          </button>
        ))}
      </div>
      {show === "liked" ? (
        liked.length === 0 ? (
          <p className="py-12 text-center text-sm text-muted-foreground">Videos you like show here.</p>
        ) : (
          <ul className="mt-2 grid grid-cols-3 gap-1">
            {liked.map((v) => <li key={v.id}><VideoThumb item={v} /></li>)}
          </ul>
        )
      ) : show === "saved" ? (
        saved.length === 0 ? (
          <p className="py-12 text-center text-sm text-muted-foreground">
            Videos you save with the bookmark button show here.
          </p>
        ) : (
          <ul className="mt-2 grid grid-cols-3 gap-1">
            {saved.map((v) => (
              <li key={v.id}>
                <VideoThumb item={v} />
              </li>
            ))}
          </ul>
        )
      ) : videos.length === 0 ? (
        <p className="py-12 text-center text-sm text-muted-foreground">
          No videos yet.{" "}
          <Link to="/post" className="font-semibold text-primary">
            Post your first one
          </Link>
        </p>
      ) : (
        <ul className="mt-2 grid grid-cols-3 gap-1">
          {videos.map((v) => (
            <li key={v.id}>
              <VideoThumb item={v} onOpen={() => setOpenVideo(v)} />
            </li>
          ))}
        </ul>
      )}

      {connections && <ConnectionsDialog profileId={profileId} userId={userId} kind={connections} onClose={() => setConnections(null)} />}
      {settingsOpen && <SettingsDialog userId={userId} username={profile.username} onClose={() => setSettingsOpen(false)} onEdit={() => { setSettingsOpen(false); setDialog("edit"); }} onPassword={() => { setSettingsOpen(false); setDialog("password"); }} onLogout={logOut} />}
      {dialog === "edit" && <EditProfile profile={profile} onClose={() => setDialog(null)} />}
      {dialog === "password" && <ChangePassword onClose={() => setDialog(null)} />}
      {connections && <ConnectionsDialog profileId={profileId} userId={userId} kind={connections} onClose={() => setConnections(null)} />}
      {openVideo && <VideoEditor item={openVideo} onClose={() => setOpenVideo(null)} />}
    </div>
  );
}



function SettingsDialog({
  userId,
  username,
  onClose,
  onEdit,
  onPassword,
  onLogout,
}: {
  userId: string;
  username: string;
  onClose: () => void;
  onEdit: () => void;
  onPassword: () => void;
  onLogout: () => void;
}) {
  const qc = useQueryClient();
  const { data: settings = DEFAULT_SETTINGS } = useMySettings(userId);
  const saveSettings = useSaveSettings(userId);
  useEffect(() => { document.documentElement.classList.toggle("light", !settings.darkMode); }, [settings.darkMode]);
  const deleteAccount = useServerFn(deleteMyAccount);
  useEffect(() => {
    let active = true;
    void (async () => {
      const { data } = await supabase.auth.getUser();
      if (!active || !data.user?.email) return;
      const { data: profileRow } = await db.from("profiles")
        .select("id, username, display_name, avatar_path")
        .eq("id", userId)
        .maybeSingle();
      if (!active || !profileRow) return;
      const account: SavedAccount = { ...profileRow, email: data.user.email };
      setSavedAccounts((old) => {
        const next = [account, ...old.filter((item) => item.id !== account.id)].slice(0, 8);
        localStorage.setItem("tolki_accounts", JSON.stringify(next));
        return next;
      });
    })();
    return () => { active = false; };
  }, [userId]);
  const [language, setLanguage] = useState(() => localStorage.getItem("tolki_language") ?? "English");
  const [savedAccounts, setSavedAccounts] = useState<SavedAccount[]>(() => {
    try { return JSON.parse(localStorage.getItem("tolki_accounts") ?? "[]") as SavedAccount[]; }
    catch { return []; }
  });
  const [showAccounts, setShowAccounts] = useState(false);
  const [selectedAccount, setSelectedAccount] = useState<SavedAccount | null>(null);
  const [accountPassword, setAccountPassword] = useState("");
  const [showBlocked, setShowBlocked] = useState(false);
  const blockedQuery = useQuery({
    queryKey: ["blocked-accounts", userId],
    enabled: showBlocked,
    queryFn: async () => {
      const { data: rows, error } = await db.from("blocked_accounts").select("blocked_id").eq("blocker_id", userId);
      if (error) throw error;
      const ids = (rows ?? []).map((row: { blocked_id: string }) => row.blocked_id);
      if (!ids.length) return [];
      const { data, error: profileError } = await db.from("profiles").select("id, username, display_name, avatar_path, is_verified").in("id", ids);
      if (profileError) throw profileError;
      return data ?? [];
    },
  });
  const unblock = useMutation({
    mutationFn: async (blockedId: string) => {
      const { error } = await db.from("blocked_accounts").delete().eq("blocker_id", userId).eq("blocked_id", blockedId);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["blocked-accounts", userId] }),
  });

  async function signOutTo(path: string) {
    await supabase.auth.signOut();
    window.location.href = path;
  }

  async function switchSavedAccount() {
    if (!selectedAccount || !accountPassword) return toast.error("Enter that account's password.");
    const { error } = await supabase.auth.signInWithPassword({ email: selectedAccount.email, password: accountPassword });
    if (error) return toast.error("Could not switch account. Check the password.");
    window.location.reload();
  }

  async function removeAccount() {
    if (!window.confirm("Permanently delete your TOLKI account, profile, videos and account data? This cannot be undone.")) return;
    const result = await deleteAccount();
    if (!result.ok) return toast.error(result.error);
    await supabase.auth.signOut();
    qc.clear();
    window.location.href = "/";
  }

  const switches = [
    ["privateAccount", "Private account", "Only followers can view your videos."],
    ["push", "Notifications", "Turn TOLKI notifications on or off."],
    ["darkMode", "Dark mode", "Use TOLKI's dark appearance."],
  ] as const;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] max-w-sm overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Settings</DialogTitle>
          <DialogDescription>Account and app preferences for @{username}.</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Button variant="secondary" className="w-full justify-start" onClick={onEdit}><Pencil /> Edit Profile</Button>
          <Button variant="secondary" className="w-full justify-start" onClick={() => { setShowAccounts((value) => !value); setSelectedAccount(null); setAccountPassword(""); }}><UserRoundPlus /> Switch Account</Button>
          <Button variant="secondary" className="w-full justify-start" onClick={() => void signOutTo("/signup")}><UserRoundPlus /> Add Account</Button>
          {showAccounts && (
            <div className="space-y-3 rounded-lg border border-border p-3">
              <p className="text-sm font-semibold">Your saved accounts</p>
              {savedAccounts.map((account) => (
                <button key={account.id} type="button" onClick={() => setSelectedAccount(account)} className="flex w-full items-center gap-3 rounded-md p-2 text-left hover:bg-secondary">
                  <Avatar path={account.avatar_path} name={account.display_name} className="h-9 w-9" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{account.display_name}</span>
                    <span className="block truncate text-xs text-muted-foreground">@{account.username}{account.id === userId ? " · Current" : ""}</span>
                  </span>
                </button>
              ))}
              {savedAccounts.length === 0 && <p className="text-xs text-muted-foreground">Accounts appear here after you sign in on this device.</p>}
              {selectedAccount && selectedAccount.id !== userId && (
                <div className="space-y-2">
                  <p className="text-xs text-muted-foreground">Enter the password for @{selectedAccount.username} to switch securely.</p>
                  <Input type="password" autoComplete="current-password" value={accountPassword} onChange={(event) => setAccountPassword(event.target.value)} placeholder="Account password" />
                  <Button className="w-full" onClick={() => void switchSavedAccount()}>Switch to @{selectedAccount.username}</Button>
                </div>
              )}
            </div>
          )}
          <Button variant="secondary" className="w-full justify-start" onClick={onPassword}><KeyRound /> Change Password</Button>
          <Button variant="secondary" className="w-full justify-start" onClick={() => setShowBlocked((value) => !value)}>Blocked Accounts</Button>
          {showBlocked && (
            <div className="rounded-lg border border-border p-3">
              {blockedQuery.isLoading ? <LoadingIndicator label="Loading blocked accounts" /> : (blockedQuery.data ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">You have not blocked anyone.</p>
              ) : (
                <ul className="space-y-3">
                  {(blockedQuery.data ?? []).map((person: { id: string; username: string; display_name: string; avatar_path: string | null }) => (
                    <li key={person.id} className="flex items-center gap-2">
                      <Avatar path={person.avatar_path} name={person.display_name} className="h-9 w-9" />
                      <span className="min-w-0 flex-1 truncate text-sm">@{person.username}</span>
                      <Button size="sm" variant="secondary" onClick={() => unblock.mutate(person.id)}>Unblock</Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          <div className="space-y-3 rounded-lg border border-border p-3">
            {switches.map(([key, label, description]) => (
              <label key={key} className="flex items-center justify-between gap-3">
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">{label}</span>
                  <span className="block text-xs text-muted-foreground">{description}</span>
                </span>
                <input
                  type="checkbox"
                  checked={settings[key]}
                  onChange={(event) => {
                    const next = { ...settings, [key]: event.target.checked };
                    saveSettings.mutate(next);
                    if (key === "darkMode") document.documentElement.classList.toggle("light", !event.target.checked);
                  }}
                  className="h-5 w-5 accent-sky-400"
                />
              </label>
            ))}
          </div>
          <label className="block rounded-lg border border-border p-3">
            <span className="mb-2 block text-sm font-semibold">Language</span>
            <select
              value={language}
              onChange={(event) => {
                setLanguage(event.target.value);
                localStorage.setItem("tolki_language", event.target.value);
              }}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              <option>English</option>
              <option>Luganda</option>
              <option>Swahili</option>
              <option>French</option>
              <option>Arabic</option>
            </select>
          </label>
          <div className="rounded-lg border border-border p-3">
            <p className="text-sm font-semibold">Help / About TOLKI</p>
            <p className="mt-1 text-xs text-muted-foreground">TOLKI — Just Watch. Share short videos, follow creators and chat with friends.</p>
          </div>
          <Button variant="secondary" className="w-full justify-start" onClick={onLogout}><LogOut /> Log Out</Button>
          <Button variant="destructive" className="w-full" onClick={() => void removeAccount()}>Delete Account</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ConnectionsDialog({
  profileId,
  userId,
  kind,
  onClose,
}: {
  profileId: string;
  userId: string;
  kind: "followers" | "following";
  onClose: () => void;
}) {
  const [search, setSearch] = useState("");
  const qc = useQueryClient();
  const { data: people = [], isLoading } = useQuery({
    queryKey: ["connections", profileId, kind],
    queryFn: async () => {
      const { data: links, error: linksError } = await supabase
        .from("follows")
        .select("follower_id, following_id")
        .eq(kind === "followers" ? "following_id" : "follower_id", profileId);
      if (linksError) throw linksError;
      const ids = (links ?? []).map((row) => kind === "followers" ? row.follower_id : row.following_id);
      if (ids.length === 0) return [];
      const { data, error } = await supabase
        .from("profiles")
        .select("id, username, display_name, avatar_path, is_verified")
        .in("id", ids)
        .order("username");
      if (error) throw error;
      return data;
    },
  });
  const { data: followingIds = [] } = useFollowing(userId);
  const { follow } = useFeedActions(userId);
  const filtered = people.filter((person) => person.username.toLowerCase().includes(search.trim().replace(/^@/, "").toLowerCase()));

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[85dvh] max-w-sm overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{kind === "followers" ? "Followers" : "Following"}</DialogTitle>
          <DialogDescription>Public {kind} for this TOLKI profile.</DialogDescription>
        </DialogHeader>
        <div className="relative">
          <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
          <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search username" className="pl-9" />
        </div>
        {isLoading ? <LoadingIndicator label={`Loading ${kind}`} /> : (
          <ul className="space-y-3">
            {filtered.map((person) => {
              const isFollowing = followingIds.includes(person.id);
              return (
                <li key={person.id} className="flex items-center gap-3">
                  <Link to="/profile" search={{ user: person.id }} onClick={onClose} className="flex min-w-0 flex-1 items-center gap-3">
                    <Avatar path={person.avatar_path} name={person.display_name} className="h-11 w-11" />
                    <span className="min-w-0">
                      <span className="flex items-center gap-1 truncate text-sm font-semibold">{person.display_name}{person.is_verified && <VerifiedBadge className="h-3.5 w-3.5" />}</span>
                      <span className="block truncate text-xs text-muted-foreground">@{person.username}</span>
                    </span>
                  </Link>
                  {person.id !== userId && (
                    <Button
                      size="sm"
                      variant={isFollowing ? "secondary" : "default"}
                      onClick={() => follow.mutate(
                        { userId: person.id, following: isFollowing },
                        { onSettled: () => qc.invalidateQueries({ queryKey: ["connections"] }) },
                      )}
                    >
                      {isFollowing ? "Following" : "Follow"}
                    </Button>
                  )}
                </li>
              );
            })}
            {filtered.length === 0 && <li className="py-8 text-center text-sm text-muted-foreground">No users found.</li>}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}

function VideoEditor({ item, onClose }: { item: FeedItem; onClose: () => void }) {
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

function EditProfile({ profile, onClose }: { profile: Profile; onClose: () => void }) {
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

function ChangePassword({ onClose }: { onClose: () => void }) {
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
