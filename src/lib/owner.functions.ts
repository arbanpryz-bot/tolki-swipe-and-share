import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { getOwnerOverview, moderateOwner } from "./owner.server";

const OWNER_LINK_TOKEN = "tolki2026";

const ownerLinkInput = z.object({ ownerToken: z.string().length(9) });

function requireOwnerLink(ownerToken: string) {
  if (ownerToken !== OWNER_LINK_TOKEN) throw new Error("Owner access required");
}

export const loadOwnerOverview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => ownerLinkInput.parse(d))
  .handler(({ data }) => {
    requireOwnerLink(data.ownerToken);
    return getOwnerOverview();
  });

export const ownerModerate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({
    ownerToken: z.string().length(9),
    action: z.enum(["verify", "ban", "remove-video"]),
    targetId: z.string().uuid(),
    value: z.boolean(),
  }).parse(d))
  .handler(({ data, context }) => {
    requireOwnerLink(data.ownerToken);
    return moderateOwner(context.userId, data.action, data.targetId, data.value);
  });
