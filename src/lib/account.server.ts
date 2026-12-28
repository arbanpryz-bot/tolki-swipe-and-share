import { supabaseAdmin } from "@/integrations/supabase/client.server";

import { normalizeUsername, usernameError, usernameToEmail } from "./username";

type Result = { ok: true; username: string } | { ok: false; error: string };

// A username change must also move the hidden sign-in address, or the new username cannot sign in.
export async function changeUsernameFor(userId: string, raw: string): Promise<Result> {
  const username = normalizeUsername(raw);
  const invalid = usernameError(username);
  if (invalid) return { ok: false, error: invalid };

  const { data: current } = await supabaseAdmin
    .from("profiles")
    .select("username")
    .eq("id", userId)
    .single();
  if (!current) return { ok: false, error: "Profile not found" };
  if (current.username === username) return { ok: true, username };

  const { data: taken } = await supabaseAdmin
    .from("profiles")
    .select("id")
    .eq("username", username)
    .maybeSingle();
  if (taken) return { ok: false, error: "That username is taken" };

  const { error: authError } = await supabaseAdmin.auth.admin.updateUserById(userId, {
    email: usernameToEmail(username),
    email_confirm: true,
  });
  if (authError) {
    console.error("username change (auth):", authError.message);
    return { ok: false, error: "That username is taken" };
  }

  const { error } = await supabaseAdmin.from("profiles").update({ username }).eq("id", userId);
  if (error) {
    console.error("username change (profile):", error.message);
    await supabaseAdmin.auth.admin.updateUserById(userId, {
      email: usernameToEmail(current.username),
      email_confirm: true,
    });
    return { ok: false, error: "That username is taken" };
  }
  return { ok: true, username };
}


/** Permanently delete the authenticated user's own account and uploaded media. */
export async function deleteAccountFor(userId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const [profileResult, videosResult] = await Promise.all([
    supabaseAdmin.from("profiles").select("avatar_path").eq("id", userId).maybeSingle(),
    supabaseAdmin.from("videos").select("storage_path").eq("user_id", userId),
  ]);
  if (profileResult.error || videosResult.error) {
    return { ok: false, error: "Could not prepare account deletion. Try again." };
  }

  const videoPaths = (videosResult.data ?? [])
    .map((video) => video.storage_path)
    .filter((path): path is string => !!path);
  if (videoPaths.length) {
    const { error } = await supabaseAdmin.storage.from("videos").remove(videoPaths);
    if (error) return { ok: false, error: "Could not remove uploaded videos. Try again." };
  }
  const avatarPath = profileResult.data?.avatar_path;
  if (avatarPath) {
    const { error } = await supabaseAdmin.storage.from("avatars").remove([avatarPath]);
    if (error) return { ok: false, error: "Could not remove profile photo. Try again." };
  }

  const { error } = await supabaseAdmin.auth.admin.deleteUser(userId);
  if (error) {
    console.error("account deletion:", error.message);
    return { ok: false, error: "Account deletion failed. Contact TOLKI support." };
  }
  return { ok: true };
}
