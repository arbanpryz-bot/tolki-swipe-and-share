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
