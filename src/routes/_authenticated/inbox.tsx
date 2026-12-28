import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, CheckCheck, Search, Send } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";

import { Avatar } from "@/components/Avatar";
import { LoadingIndicator } from "@/components/LoadingIndicator";
import { VideoThumb } from "@/components/VideoThumb";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { fetchFeed, fetchInbox, searchPeople, timeAgo, useFeedActions, useFollowing } from "@/lib/data";

// These tables are added by the direct-chat migration.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as unknown as SupabaseClient<any, "public", any>;

type Person = {
  id: string;
  username: string;
  display_name: string;
  avatar_path: string | null;
  is_verified: boolean;
};
type ChatSummary = Person & {
  conversationId: string;
  lastMessage: string;
  lastAt: string;
  unread: number;
};
type ActiveChat = Person & { conversationId: string };

export const Route = createFileRoute("/_authenticated/inbox")({
  head: () => ({ meta: [{ title: "Inbox — TOLKI" }] }),
  component: InboxPage,
});

function InboxPage() {
  const { userId } = Route.useRouteContext();
  const qc = useQueryClient();
  const [tab, setTab] = useState<"chats" | "followers" | "activities">("chats");
  const [search, setSearch] = useState("");
  const [activeChat, setActiveChat] = useState<ActiveChat | null>(null);
  const [messageText, setMessageText] = useState("");
  const { data: items = [], isLoading, isError } = useQuery({
    queryKey: ["inbox", userId],
    queryFn: () => fetchInbox(userId),
  });
  const { data: followingIds = [] } = useFollowing(userId);
  const { follow } = useFeedActions(userId);

  const peopleQuery = useQuery({
    queryKey: ["inbox-search", search],
    enabled: search.trim().replace(/^@/, "").length >= 2 && !activeChat,
    queryFn: () => searchPeople(search),
  });

  const chatsQuery = useQuery({
    queryKey: ["direct-conversations", userId],
    queryFn: async (): Promise<ChatSummary[]> => {
      const { data: conversations, error } = await db
        .from("direct_conversations")
        .select("id, user_low, user_high, updated_at")
        .or(`user_low.eq.${userId},user_high.eq.${userId}`)
        .order("updated_at", { ascending: false });
      if (error) { console.error("[TOLKI inbox] Chats query failed:", error); throw error; }
      if (!conversations?.length) return [];
      const otherIds = conversations.map((conversation: { user_low: string; user_high: string }) =>
        conversation.user_low === userId ? conversation.user_high : conversation.user_low,
      );
      const ids = conversations.map((conversation: { id: string }) => conversation.id);
      const [profilesResult, messagesResult, unreadResult] = await Promise.all([
        db.from("profiles").select("id, username, display_name, avatar_path, is_verified").in("id", otherIds),
        db.from("messages").select("conversation_id, body, sender_id, created_at").in("conversation_id", ids).order("created_at", { ascending: false }).limit(300),
        db.from("messages").select("conversation_id").in("conversation_id", ids).neq("sender_id", userId).is("seen_at", null),
      ]);
      if (profilesResult.error) { console.error("[TOLKI inbox] Chat profiles failed:", profilesResult.error); throw profilesResult.error; }
      if (messagesResult.error) { console.error("[TOLKI inbox] Chat messages failed:", messagesResult.error); throw messagesResult.error; }
      if (unreadResult.error) { console.error("[TOLKI inbox] Unread chat count failed:", unreadResult.error); throw unreadResult.error; }
      const profiles = new Map((profilesResult.data ?? []).map((person: Person) => [person.id, person]));
      const latest = new Map<string, { body: string; created_at: string }>();
      for (const message of messagesResult.data ?? []) {
        if (!latest.has(message.conversation_id)) latest.set(message.conversation_id, message);
      }
      const unread = new Map<string, number>();
      for (const message of unreadResult.data ?? []) {
        unread.set(message.conversation_id, (unread.get(message.conversation_id) ?? 0) + 1);
      }
      return conversations.flatMap((conversation: { id: string; user_low: string; user_high: string; updated_at: string }) => {
        const otherId = conversation.user_low === userId ? conversation.user_high : conversation.user_low;
        const person = profiles.get(otherId);
        if (!person) return [];
        const last = latest.get(conversation.id);
        return [{
          ...person,
          conversationId: conversation.id,
          lastMessage: last?.body ?? "Start a conversation",
          lastAt: last?.created_at ?? conversation.updated_at,
          unread: unread.get(conversation.id) ?? 0,
        }];
      });
    },
    refetchInterval: 8000,
  });

  const messagesQuery = useQuery({
    queryKey: ["messages", activeChat?.conversationId],
    enabled: !!activeChat,
    refetchInterval: 2500,
    queryFn: async () => {
      const { data, error } = await db
        .from("messages")
        .select("id, sender_id, body, created_at, seen_at")
        .eq("conversation_id", activeChat?.conversationId)
        .order("created_at");
      if (error) throw error;
      return data ?? [];
    },
  });

  useEffect(() => {
    if (!activeChat || !messagesQuery.data?.some((message: { sender_id: string; seen_at: string | null }) => message.sender_id !== userId && !message.seen_at)) return;
    void db.from("messages")
      .update({ seen_at: new Date().toISOString() })
      .eq("conversation_id", activeChat.conversationId)
      .neq("sender_id", userId)
      .is("seen_at", null)
      .then(() => {
        void qc.invalidateQueries({ queryKey: ["direct-conversations", userId] });
        void qc.invalidateQueries({ queryKey: ["messages", activeChat.conversationId] });
      });
  }, [activeChat, messagesQuery.data, qc, userId]);

  const sendMessage = useMutation({
    mutationFn: async (body: string) => {
      if (!activeChat) return;
      const { error } = await db.from("messages").insert({
        conversation_id: activeChat.conversationId,
        sender_id: userId,
        body,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setMessageText("");
      void qc.invalidateQueries({ queryKey: ["messages", activeChat?.conversationId] });
      void qc.invalidateQueries({ queryKey: ["direct-conversations", userId] });
    },
  });

  async function openChat(person: Person) {
    const { data, error } = await db.rpc("get_or_create_direct_conversation", { p_other_user: person.id });
    if (error) { console.error("[TOLKI inbox] Could not open chat:", error); return; }
    setSearch("");
    setActiveChat({ ...person, conversationId: data });
    void qc.invalidateQueries({ queryKey: ["direct-conversations", userId] });
  }

  async function markRead(nextTab: "chats" | "followers" | "activities") {
    setTab(nextTab);
    if (nextTab === "followers" || nextTab === "activities") {
      const field = nextTab === "followers" ? "followers_read_at" : "activities_read_at";
      await db.from("inbox_reads").upsert(
        { user_id: userId, [field]: new Date().toISOString(), updated_at: new Date().toISOString() },
        { onConflict: "user_id" },
      );
    }
  }

  function submitMessage(event: FormEvent) {
    event.preventDefault();
    const body = messageText.trim();
    if (body && !sendMessage.isPending) sendMessage.mutate(body);
  }

  const { data: activityVideos = [] } = useQuery({
    queryKey: ["inbox-activity-videos", userId, items.map((item) => item.videoId).filter(Boolean).join(",")],
    enabled: items.some((item) => !!item.videoId),
    queryFn: async () => {
      const ids = [...new Set(items.map((item) => item.videoId).filter((id): id is string => !!id))];
      const results = await Promise.all(ids.map((id) => fetchFeed(userId, { id })));
      return results.flat();
    },
  });

  if (activeChat) {
    const messages = messagesQuery.data ?? [];
    return (
      <section className="flex h-full min-h-0 flex-col">
        <header className="flex items-center gap-3 border-b border-border p-3">
          <button type="button" onClick={() => setActiveChat(null)} aria-label="Back to inbox">
            <ArrowLeft className="h-5 w-5" />
          </button>
          <Link to="/profile" search={{ user: activeChat.id }} className="flex min-w-0 items-center gap-3">
            <Avatar path={activeChat.avatar_path} name={activeChat.display_name} className="h-10 w-10" />
            <span className="flex min-w-0 items-center gap-1 truncate font-semibold">
              @{activeChat.username}{activeChat.is_verified && <VerifiedBadge />}
            </span>
          </Link>
        </header>
        <div className="flex-1 space-y-3 overflow-y-auto p-3">
          {messagesQuery.isLoading ? <LoadingIndicator label="Loading messages" /> : messages.map((message: { id: string; sender_id: string; body: string; created_at: string; seen_at: string | null }) => {
            const mine = message.sender_id === userId;
            return (
              <div key={message.id} className={mine ? "flex justify-end" : "flex justify-start"}>
                <div className={mine ? "max-w-[82%] rounded-2xl rounded-br-sm bg-primary px-3 py-2 text-primary-foreground" : "max-w-[82%] rounded-2xl rounded-bl-sm bg-secondary px-3 py-2"}>
                  <p className="whitespace-pre-wrap break-words text-sm">{message.body}</p>
                  <p className="mt-1 flex items-center justify-end gap-1 text-[10px] opacity-70">
                    {new Date(message.created_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
                    {mine && (message.seen_at ? <><CheckCheck className="h-3 w-3" /> Seen</> : "✓ Sent")}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
        <form onSubmit={submitMessage} className="flex gap-2 border-t border-border p-3">
          <Input value={messageText} onChange={(event) => setMessageText(event.target.value)} placeholder="Write a message…" maxLength={4000} className="h-11 rounded-full bg-secondary" />
          <Button type="submit" size="icon" disabled={!messageText.trim() || sendMessage.isPending} aria-label="Send message" className="h-11 w-11 shrink-0 rounded-full">
            <Send className="h-5 w-5" />
          </Button>
        </form>
      </section>
    );
  }

  const followers = items.filter((item) => item.text === "started following you");
  const activities = items.filter((item) => item.text !== "started following you");
  const searchResults = (peopleQuery.data ?? []).filter((person) => person.id !== userId);

  return (
    <div className="p-4">
      <h1 className="text-2xl font-bold">Inbox</h1>
      <div className="mt-4 grid grid-cols-3 border-b border-border text-sm font-semibold">
        {(["chats", "followers", "activities"] as const).map((name) => (
          <button key={name} type="button" onClick={() => void markRead(name)} className={`border-b-2 pb-3 capitalize ${tab === name ? "border-sky-400 text-sky-400" : "border-transparent text-muted-foreground"}`}>
            {name === "followers" ? "New Followers" : name}
          </button>
        ))}
      </div>

      {tab === "chats" && (
        <>
          <div className="relative mt-4">
            <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
            <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by username" className="pl-9" />
          </div>
          {search.trim().length >= 2 && (
            <ul className="mt-3 space-y-3">
              {peopleQuery.isLoading && <li><LoadingIndicator label="Searching users" /></li>}
              {peopleQuery.isError && <li className="py-3 text-center text-sm text-destructive">Could not search users. Try again.</li>}
              {!peopleQuery.isLoading && !peopleQuery.isError && searchResults.length === 0 && <li className="py-3 text-center text-sm text-muted-foreground">No users found.</li>}
              {searchResults.map((person) => (
                <li key={person.id}>
                  <button type="button" onClick={() => void openChat(person)} className="flex w-full items-center gap-3 text-left">
                    <Avatar path={person.avatar_path} name={person.display_name} className="h-11 w-11" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1 text-sm font-semibold">{person.display_name}{person.is_verified && <VerifiedBadge />}</span>
                      <span className="text-xs text-muted-foreground">@{person.username}</span>
                    </span>
                    <span className="text-xs text-sky-400">Message</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <h2 className="mt-6 text-sm font-semibold">Recent chats</h2>
          {chatsQuery.isLoading ? <LoadingIndicator label="Loading chats" /> : chatsQuery.isError ? <p className="py-6 text-center text-sm text-destructive">Could not load chats. Try again.</p> : (
            <ul className="mt-3 space-y-4">
              {(chatsQuery.data ?? []).map((chat) => (
                <li key={chat.conversationId}>
                  <button type="button" onClick={() => setActiveChat(chat)} className="flex w-full items-center gap-3 text-left">
                    <Avatar path={chat.avatar_path} name={chat.display_name} className="h-12 w-12" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1 text-sm font-semibold">{chat.display_name}{chat.is_verified && <VerifiedBadge />}</span>
                      <span className="block truncate text-xs text-muted-foreground">{chat.lastMessage}</span>
                    </span>
                    <span className="text-right text-[11px] text-muted-foreground">{timeAgo(chat.lastAt)}{chat.unread > 0 && <span className="mt-1 block rounded-full bg-red-600 px-2 py-0.5 text-center text-white">{chat.unread}</span>}</span>
                  </button>
                </li>
              ))}
              {!chatsQuery.isLoading && !(chatsQuery.data ?? []).length && <li className="py-8 text-center text-sm text-muted-foreground">Search a username above to start your first chat.</li>}
            </ul>
          )}
        </>
      )}

      {tab === "followers" && (
        <>
          {isLoading && <LoadingIndicator label="Loading new followers" />}
          {isError && <p className="py-8 text-center text-sm text-muted-foreground">Could not load followers. Try again.</p>}
          {!isLoading && followers.length === 0 && <p className="py-10 text-center text-sm text-muted-foreground">No new followers yet</p>}
          <ul className="mt-4 space-y-4">
            {followers.map((item) => {
              const alreadyFollowing = followingIds.includes(item.userId);
              return (
                <li key={item.key} className="flex items-center gap-3">
                  <Link to="/profile" search={{ user: item.userId }} className="flex min-w-0 flex-1 items-center gap-3">
                    <Avatar path={item.avatarPath} name={item.username} className="h-11 w-11" />
                    <span className="min-w-0 text-sm">
                      <span className="flex items-center gap-1 font-semibold">@{item.username}{item.verified && <VerifiedBadge />}</span>
                      <span className="block text-xs text-muted-foreground">started following you · {timeAgo(item.at)}</span>
                    </span>
                  </Link>
                  <Button size="sm" variant={alreadyFollowing ? "secondary" : "default"} disabled={alreadyFollowing || !item.userId || follow.isPending} onClick={() => follow.mutate({ userId: item.userId, following: false })}>
                    {alreadyFollowing ? "Following" : "Follow Back"}
                  </Button>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {tab === "activities" && (
        <>
          {isLoading && <LoadingIndicator label="Loading activities" />}
          {isError && <p className="py-8 text-center text-sm text-muted-foreground">Could not load activity. Try again.</p>}
          {!isLoading && activities.length === 0 && <p className="py-10 text-center text-sm text-muted-foreground">No activities yet</p>}
          <ul className="mt-4 space-y-4">
            {activities.map((item) => {
              const video = activityVideos.find((candidate) => candidate.id === item.videoId);
              return (
                <li key={item.key} className="flex items-center gap-3">
                  <Link to="/profile" search={{ user: item.userId }} className="flex min-w-0 flex-1 items-center gap-3">
                    <Avatar path={item.avatarPath} name={item.username} className="h-11 w-11" />
                    <p className="min-w-0 flex-1 break-words text-sm">
                      <span className="inline-flex items-center gap-1 font-semibold">@{item.username}{item.verified && <VerifiedBadge />}</span> {item.text}
                      <span className="ml-1 text-xs text-muted-foreground">{timeAgo(item.at)}</span>
                    </p>
                  </Link>
                  {video && <div className="h-14 w-10 shrink-0 overflow-hidden rounded"><VideoThumb item={video} /></div>}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
