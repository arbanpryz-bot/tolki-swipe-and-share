import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Music2 } from "lucide-react";
import { Avatar } from "@/components/Avatar";
import { LoadingIndicator } from "@/components/LoadingIndicator";
import { VideoThumb } from "@/components/VideoThumb";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useMediaUrl } from "@/lib/data";

export const Route = createFileRoute("/_authenticated/sound/$soundId")({
  component: SoundPage,
  head: () => ({ meta: [{ title: "Sound — TOLKI" }] }),
});

function SoundPage() {
  const { soundId } = Route.useParams();
  const { data, isLoading } = useQuery({
    queryKey: ["sound", soundId],
    queryFn: async () => {
      const { data: source, error } = await supabase.from("videos").select("id,user_id,storage_path,video_url,sound_name,caption,profiles!videos_user_id_fkey(username,avatar_path)").eq("id", soundId).maybeSingle();
      if (error) throw error;
      if (!source) throw new Error("Sound not found");
      const { data: uses, error: usesError } = await supabase.from("videos").select("id,user_id,storage_path,video_url,caption,created_at,profiles!videos_user_id_fkey(username,avatar_path)").or(`id.eq.${soundId},sound_source_video_id.eq.${soundId}`).is("removed_at", null).order("created_at", { ascending: false });
      if (usesError) throw usesError;
      return { source, uses: uses ?? [] };
    },
  });
  const sourceStorageUrl = useMediaUrl("videos", data?.source.storage_path);
  const sourceUrl = data?.source.video_url ?? sourceStorageUrl;
  if (isLoading) return <LoadingIndicator label="Loading sound" />;
  if (!data) return <div className="p-8 text-center">Sound not found.</div>;
  const owner = data.source.profiles;
  const name = data.source.sound_name || data.source.caption?.slice(0, 48) || "Original sound";
  return (
    <main className="min-h-full bg-black p-4 text-white">
      <Link to="/home" className="mb-5 inline-flex items-center gap-2 text-sm text-zinc-300"><ArrowLeft className="h-4 w-4" /> Back</Link>
      <section className="rounded-2xl border border-zinc-800 bg-zinc-950 p-5">
        <div className="flex items-center gap-4">
          <div className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-full border-4 border-red-600 bg-zinc-900">
            {sourceUrl ? <video src={sourceUrl} muted playsInline autoPlay loop className="h-full w-full object-cover" /> : <Music2 className="h-9 w-9 text-red-500" />}
          </div>
          <div className="min-w-0"><p className="text-xs uppercase tracking-widest text-red-500">TOLKI SOUND</p><h1 className="truncate text-xl font-black">{name}</h1><p className="text-sm text-zinc-400">Original audio · @{owner?.username || "creator"}</p></div>
        </div>
        <p className="mt-4 text-sm text-zinc-400">{data.uses.length} videos using this sound</p>
        <Button asChild className="mt-4 h-12 w-full bg-red-600 font-bold text-white hover:bg-red-700"><Link to="/post" search={{ sound: soundId }}>Use This Sound</Link></Button>
      </section>
      <h2 className="mb-3 mt-7 text-lg font-bold">Videos using this sound</h2>
      {data.uses.length ? <ul className="grid grid-cols-3 gap-1">{data.uses.map((v) => <li key={v.id}><VideoThumb item={{ id:v.id, userId:v.user_id, storagePath:v.storage_path, videoUrl:v.video_url, username:v.profiles?.username || "tolki", avatarPath:v.profiles?.avatar_path || null, caption:v.caption || "", soundSourceVideoId:soundId, soundName:name, verified:false, views:0, likes:0, comments:0, saves:0, liked:false, saved:false, following:false, createdAt:v.created_at }} /></li>)}</ul> : <p className="py-8 text-center text-sm text-zinc-500">No videos have used this sound yet.</p>}
    </main>
  );
}
