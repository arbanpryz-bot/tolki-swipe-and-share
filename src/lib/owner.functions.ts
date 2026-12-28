import { createMiddleware, createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { getOwnerOverview, moderateOwner } from "./owner.server";

// Server functions do not automatically receive the Supabase browser session.
// Forward the signed-in user's access token explicitly; the server middleware
// validates it with Supabase before allowing any owner operation.
const ownerBrowserAuth = createMiddleware({ type: "function" }).client(async ({ next }) => {
  const { data, error } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (error || !token) {
    throw new Error("Unauthorized: Please sign in again to open Owner Mode.");
  }
  return next({
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
});

export const loadOwnerOverview = createServerFn({ method: "POST" })
  .middleware([ownerBrowserAuth, requireSupabaseAuth])
  .inputValidator((d) => z.object({}).parse(d))
  .handler(({ context }) => getOwnerOverview(context.supabase, context.userId));

export const ownerModerate = createServerFn({ method: "POST" })
  .middleware([ownerBrowserAuth, requireSupabaseAuth])
  .inputValidator((d) => z.object({
    action: z.enum(["verify", "ban", "remove-video", "delete-user"]),
    targetId: z.string().uuid(),
    value: z.boolean(),
  }).parse(d))
  .handler(({ data, context }) =>
    moderateOwner(context.supabase, context.userId, data.action, data.targetId, data.value)
  );
