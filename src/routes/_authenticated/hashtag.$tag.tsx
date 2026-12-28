import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { LoadingIndicator } from "@/components/LoadingIndicator";
import { VideoThumb } from "@/components/VideoThumb";
import { fetchFeed } from "@/lib/data";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated/hashtag/$tag")({
  component: HashtagPage,
  head: () => ({ meta: [{ title: "Hashtag — TOLKI" }] }),
});
function HashtagPage() {
  const { tag } = Route.useParams();
  const { userId } = Route.useRouteContext();
  const query = useQuery({
    queryKey: ["hashtag-videos", tag, userId],
    queryFn: async () => {
      const { data, error } = await supabase.from("video_hashtags").select("video_id,created_at").ilike("hashtag", tag).order("created_at", { ascending: false }).limit(500);
      if (error) throw error;
      const ids = [...new Set((data ?? []).map(row => row.video_id))];
      return fetchFeed(userId, { ids });
    },
  });
  return <div className="min-h-full p-4">
    <div className="mb-4 flex items-center gap-3"><Link to="/home" aria-label="Back" className="grid h-9 w-9 place-items-center rounded-full bg-secondary"><ArrowLeft className="h-5 w-5"/></Link><div><h1 className="text-xl font-bold text-sky-400">#{tag}</h1><p className="text-xs text-muted-foreground">{query.data?.length ?? 0} videos</p></div></div>
    {query.isLoading ? <LoadingIndicator label="Loading hashtag videos"/> : query.isError ? <p className="py-12 text-center text-sm text-muted-foreground">Could not load hashtag videos.</p> : (query.data ?? []).length ? <div className="grid grid-cols-3 gap-1.5">{query.data!.map(item=><VideoThumb key={item.id} item={item}/>)}</div> : <p className="py-16 text-center text-sm text-muted-foreground">No videos with this hashtag yet.</p>}
  </div>;
}
