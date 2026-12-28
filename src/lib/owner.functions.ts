import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { getOwnerOverview, moderateOwner } from "./owner.server";

// TanStack Start registers this as a server function (not a hand-written
// /api/owner URL). It uses the framework's generated server-function endpoint.
// No owner code/password/token is checked by this API.
export const loadOwnerOverview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({}).parse(d))
  .handler(() => getOwnerOverview());

export const ownerModerate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({
    action: z.enum(["verify", "ban", "remove-video"]),
    targetId: z.string().uuid(),
    value: z.boolean(),
  }).parse(d))
  .handler(({ data, context }) =>
    moderateOwner(context.userId, data.action, data.targetId, data.value)
  );
