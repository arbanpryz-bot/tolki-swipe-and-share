import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Camera, CameraOff, FlipHorizontal, Flashlight, ImagePlus, Music2, Search, Tag, Upload, Video, X } from "lucide-react";
import { toast } from "sonner";
import { Avatar } from "@/components/Avatar";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { searchPeople } from "@/lib/data";
import { getUploadState, subscribeUpload, startPostUpload, retryPostUpload, dismissUpload } from "@/lib/uploadQueue";

export const Route = createFileRoute("/_authenticated/post")({
  validateSearch: (search: Record<string, unknown>) => ({ sound: typeof search["sound"] === "string" ? search["sound"] : undefined }),
  head: () => ({ meta: [{ title: "Post — TOLKI" }] }),
  component: PostPage,
});
const MAX_BYTES = 50 * 1024 * 1024;
const FILTERS = [
  ["Normal", "none"], ["Bright", "brightness(1.25) saturate(1.12)"],
  ["Warm", "sepia(.22) saturate(1.25)"], ["Cool", "hue-rotate(12deg) saturate(.9)"],
  ["Black & White", "grayscale(1)"], ["Vintage", "sepia(.38) contrast(1.12) saturate(.8)"],
  ["Beauty", "brightness(1.08) saturate(1.08) contrast(.96)"],
] as const;

function PostPage() {
  const { userId } = Route.useRouteContext();
  const { sound } = Route.useSearch();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const cameraVideo = useRef<HTMLVideoElement>(null);
  const soundPreviewAudio = useRef<HTMLAudioElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [previewFullScreen, setPreviewFullScreen] = useState(false);
  const [caption, setCaption] = useState("");
  const [filter, setFilter] = useState("Normal");
  const [cameraOpen, setCameraOpen] = useState(false);
  const [recording, setRecording] = useState(false);
  const [facing, setFacing] = useState<"user" | "environment">("environment");
  const [flash, setFlash] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [soundId, setSoundId] = useState<string | null>(sound ?? null);
  const [soundSearch, setSoundSearch] = useState("");
  const [soundPreviewUrl, setSoundPreviewUrl] = useState<string | null>(null);
  const [previewingSound, setPreviewingSound] = useState<string | null>(null);
  const [showSounds, setShowSounds] = useState(false);
  const [originalVolume, setOriginalVolume] = useState(1);
  const [musicVolume, setMusicVolume] = useState(1);
  const [showTags, setShowTags] = useState(false);
  const [tagSearch, setTagSearch] = useState("");
  const [tagged, setTagged] = useState<Array<{id:string;username:string;avatar_path:string|null;is_verified:boolean}>>([]);
  const upload = useSyncExternalStore(subscribeUpload, getUploadState, getUploadState);

  const sounds = useQuery({
    queryKey: ["post-sounds", soundSearch],
    queryFn: async () => {
      let q = supabase.from("videos").select("id,sound_name,user_id,storage_path,video_url,profiles!videos_user_id_fkey(username,avatar_path,is_verified)").not("sound_name", "is", null).order("created_at", { ascending: false }).limit(50);
      if (soundSearch.trim()) q = q.ilike("sound_name", `%${soundSearch.trim().replace(/[%_]/g,"")}%`);
      const {data,error}=await q; if(error) throw error; return data ?? [];
    },
    enabled: showSounds,
  });
  const people = useQuery({
    queryKey: ["post-tag-search", tagSearch],
    queryFn: () => searchPeople(tagSearch),
    enabled: showTags,
  });
  const hashtags = useMemo(() => [...new Set((caption.match(/#[a-zA-Z0-9_]+/g) ?? []).map(x => x.slice(1).toLowerCase()))], [caption]);
  const hashSuggestions = useQuery({
    queryKey: ["post-hashtag-suggestions", caption.match(/#[a-zA-Z0-9_]*$/)?.[0] ?? ""],
    enabled: /#[a-zA-Z0-9_]*$/.test(caption),
    queryFn: async () => {
      const term = caption.match(/#([a-zA-Z0-9_]*)$/)?.[1] ?? "";
      let q = supabase.from("video_hashtags").select("hashtag").limit(1000);
      if (term) q = q.ilike("hashtag", `${term}%`);
      const {data,error}=await q; if(error) throw error;
      const counts = new Map<string,number>();
      for (const row of data ?? []) counts.set(row.hashtag, (counts.get(row.hashtag) ?? 0) + 1);
      return [...counts].sort((a,b)=>b[1]-a[1]).slice(0,8);
    },
  });

  useEffect(() => {
    if (!file) { setPreview(null); return; }
    const url = URL.createObjectURL(file); setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => () => stopCamera(), []);
  function stopCamera() {
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
  }
  async function openCamera(nextFacing = facing) {
    try {
      stopCamera();
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: nextFacing }, width: { ideal: 1080 }, height: { ideal: 1920 } }, audio: true });
      streamRef.current = stream;
      setCameraOpen(true); setCameraError("");
      if (cameraVideo.current) { cameraVideo.current.srcObject = stream; await cameraVideo.current.play(); }
      setFacing(nextFacing);
    } catch (e) { setCameraError(e instanceof Error ? e.message : "Camera permission is unavailable"); }
  }
  useEffect(() => {
    if (cameraOpen && streamRef.current && cameraVideo.current) {
      cameraVideo.current.srcObject = streamRef.current;
      void cameraVideo.current.play().catch(()=>undefined);
    }
  }, [cameraOpen]);
  function startRecording() {
    const stream = streamRef.current;
    if (!stream) return;
    const mime = ["video/webm;codecs=vp9,opus","video/webm;codecs=vp8,opus","video/webm"].find(t => MediaRecorder.isTypeSupported(t));
    const recorder = new MediaRecorder(stream, mime ? {mimeType:mime} : undefined);
    chunksRef.current=[];
    recorder.ondataavailable = e => { if(e.data.size) chunksRef.current.push(e.data); };
    recorder.onstop = () => {
      const blob = new Blob(chunksRef.current,{type:recorder.mimeType || "video/webm"});
      const captured = new File([blob], `tolki-${Date.now()}.webm`,{type:blob.type});
      if(captured.size > MAX_BYTES) toast.error("Video is over 50 MB");
      else { setFile(captured); setPreviewFullScreen(true); }
      stopCamera(); setCameraOpen(false); setRecording(false);
    };
    recorderRef.current=recorder; recorder.start(); setRecording(true);
  }
  function takePhoto() {
    const video = cameraVideo.current;
    if(!video || !video.videoWidth) return;
    const canvas=document.createElement("canvas"); canvas.width=video.videoWidth; canvas.height=video.videoHeight;
    const ctx=canvas.getContext("2d"); if(!ctx) return;
    ctx.filter=FILTERS.find(x=>x[0]===filter)?.[1] ?? "none";
    ctx.drawImage(video,0,0);
    const still=canvas.captureStream(24);
    const photoMime=MediaRecorder.isTypeSupported("video/webm")?"video/webm":undefined;
    const recorder=new MediaRecorder(still,photoMime?{mimeType:photoMime}:undefined);
    const chunks:Blob[]=[]; recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
    recorder.onstop=()=>{const blob=new Blob(chunks,{type:recorder.mimeType||"video/webm"});setFile(new File([blob],`tolki-photo-${Date.now()}.webm`,{type:blob.type}));still.getTracks().forEach(t=>t.stop());stopCamera();setCameraOpen(false);};
    recorder.start(); window.setTimeout(()=>recorder.stop(),3000);
  }
  async function toggleFlash() {
    const track=streamRef.current?.getVideoTracks()[0]; if(!track) return;
    try { await track.applyConstraints({advanced:[{torch:!flash} as MediaTrackConstraintSet]}); setFlash(!flash); }
    catch { toast.error("Flash is not supported by this camera"); }
  }
  function pick(picked?:File) {
    if(!picked) return;
    if(!picked.type.startsWith("video/")) return void toast.error("Choose a video file");
    if(picked.size>MAX_BYTES) return void toast.error("Videos can be up to 50 MB");
    setFile(picked);
  }
  function chooseHashtag(tag:string) { setCaption(value=>value.replace(/#[a-zA-Z0-9_]*$/, `#${tag} `)); }
  async function previewSound(row: {id:string;video_url:string|null;storage_path:string|null}) {
    const url = row.video_url ?? (row.storage_path ? (await supabase.storage.from("videos").createSignedUrl(row.storage_path, 3600)).data?.signedUrl : null);
    if (!url) return toast.error("Sound preview is unavailable");
    setSoundPreviewUrl(url); setPreviewingSound(row.id);
    window.setTimeout(() => { void soundPreviewAudio.current?.play().catch(() => toast.error("Could not play sound preview")); }, 50);
  }
  async function postNow() {
    if(!file) return;
    const finalCaption=[caption.trim(),...tagged.map(person=>`@${person.username}`)].filter(Boolean).join(" ");
    const payload={file,userId,caption:finalCaption,soundId,filter:filter.toLowerCase().replace(/[^a-z]+/g,"_"),originalVolume,musicVolume,taggedUserIds:tagged.map(p=>p.id),hashtags};
    void startPostUpload(payload).then(async () => { await qc.invalidateQueries({queryKey:["feed"]}); }).catch(() => undefined);
    await navigate({to:"/home",search:{}});
  }
  async function retry() {
    if(!file || !upload) return;
    try { await retryPostUpload(); await qc.invalidateQueries({queryKey:["feed"]}); }
    catch { toast.error("Upload failed again"); }
  }

  return <div className="flex min-h-full flex-col gap-4 p-4">
    <h1 className="text-2xl font-bold">New post</h1>
    {previewFullScreen && preview && <div className="fixed inset-0 z-[100] h-[100dvh] w-screen overflow-hidden bg-black">
      <video src={preview} autoPlay playsInline loop controls className="absolute inset-0 h-full w-full bg-black object-cover" style={{filter:FILTERS.find(x=>x[0]===filter)?.[1]}}/>
      <button type="button" onClick={()=>setPreviewFullScreen(false)} aria-label="Close preview" className="absolute right-4 top-[max(1rem,env(safe-area-inset-top))] grid h-10 w-10 place-items-center rounded-full bg-black/60 text-white"><X/></button>
      <div className="absolute inset-x-0 bottom-0 bg-linear-to-t from-black via-black/80 to-transparent px-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-16">
        <p className="mb-2 text-center text-sm font-semibold text-white">Choose a filter</p>
        <div className="flex gap-2 overflow-x-auto pb-3">{FILTERS.map(([name,css])=><button key={name} type="button" onClick={()=>setFilter(name)} className={`min-w-16 rounded-lg border px-3 py-2 text-xs ${filter===name?"border-sky-400 bg-sky-500/20 text-sky-300":"border-white/40 bg-black/50 text-white"}`}><span className="mb-1 block h-8 w-10 rounded bg-gradient-to-br from-neutral-400 to-neutral-800" style={{filter:css}}/>{name}</button>)}</div>
        <Button type="button" onClick={()=>setPreviewFullScreen(false)} className="h-12 w-full bg-red-600 text-white hover:bg-red-700">Continue to post</Button>
      </div>
    </div>}
    {soundId && <div className="flex items-center justify-between rounded-lg border border-sky-500/40 bg-sky-500/10 p-3 text-sm text-sky-400">♫ Sound attached <button onClick={()=>setSoundId(null)} aria-label="Remove sound"><X className="h-4 w-4"/></button></div>}
    {cameraOpen ? <div className="fixed inset-0 z-[100] h-[100dvh] w-screen overflow-hidden bg-black">
      <video ref={cameraVideo} autoPlay playsInline muted className="absolute inset-0 h-full w-full object-cover" style={{filter:FILTERS.find(x=>x[0]===filter)?.[1]}}/>
      <div className="absolute inset-x-3 top-[max(1rem,env(safe-area-inset-top))] z-10 flex justify-between">
        <Button size="icon" variant="secondary" onClick={()=>{stopCamera();setCameraOpen(false);}}><X/></Button>
        <Button size="icon" variant="secondary" onClick={()=>void toggleFlash()}><Flashlight className={flash?"text-sky-400":""}/></Button>
        <Button size="icon" variant="secondary" onClick={()=>void openCamera(facing==="user"?"environment":"user")}><FlipHorizontal/></Button>
      </div>
      {cameraError && <p className="p-2 text-sm text-red-400">{cameraError}</p>}
      <div className="absolute inset-x-0 bottom-[max(1.5rem,env(safe-area-inset-bottom))] z-10 flex justify-center gap-5">
        <Button variant="secondary" onClick={takePhoto} disabled={recording}><Camera/> Photo</Button>
        <Button onClick={recording?()=>recorderRef.current?.stop():startRecording} className="bg-red-600 text-white hover:bg-red-700"><span className="mr-1 h-3 w-3 rounded-full bg-white"/>{recording?"Stop":"Record"}</Button>
      </div>
    </div> : <label className="relative grid aspect-[9/14] w-full cursor-pointer place-items-center overflow-hidden rounded-2xl border border-dashed border-input bg-card">
      {preview ? <video src={preview} controls playsInline loop className="h-full w-full object-contain" style={{filter:FILTERS.find(x=>x[0]===filter)?.[1]}}/> :
      <span className="flex flex-col items-center gap-2 text-muted-foreground"><Upload className="h-10 w-10 text-primary"/>Upload video</span>}
      <input type="file" accept="video/*" aria-label="Upload from files" className="sr-only" onChange={e=>pick(e.target.files?.[0])}/>
    </label>}
    <div className="grid grid-cols-2 gap-2">
      <Button variant="secondary" onClick={()=>void openCamera()}><Video className="mr-2 h-4 w-4"/>Open camera</Button>
      <label className="flex h-10 cursor-pointer items-center justify-center rounded-md border border-input bg-secondary text-sm font-medium"><ImagePlus className="mr-2 h-4 w-4"/>Upload from files<input type="file" accept="video/*" className="sr-only" onChange={e=>pick(e.target.files?.[0])}/></label>
    </div>
    {preview && <div className="flex flex-wrap items-center justify-between gap-2"><span className="truncate text-xs text-muted-foreground">{file?.name}</span><Button size="sm" variant="ghost" onClick={()=>setFile(null)}>Remove media</Button></div>}
    <section className="space-y-2"><p className="text-sm font-semibold">Filters</p><div className="grid grid-cols-4 gap-2">{FILTERS.map(([name,css])=><button key={name} onClick={()=>setFilter(name)} className={`rounded-lg border p-2 text-xs ${filter===name?"border-sky-400 bg-sky-500/10 text-sky-400":"border-border"}`}><span className="mb-1 block aspect-square rounded bg-gradient-to-br from-neutral-400 to-neutral-800" style={{filter:css}}/>{name}</button>)}</div></section>
    <Textarea value={caption} onChange={e=>setCaption(e.target.value)} placeholder="Write a caption… Use #hashtags and @mentions" aria-label="Caption" maxLength={300} rows={3}/>
    {hashSuggestions.data && hashSuggestions.data.length>0 && <div className="rounded-lg border border-border p-2"><p className="mb-1 text-xs text-muted-foreground">Popular hashtags</p>{hashSuggestions.data.map(([tag,count])=><button key={tag} onClick={()=>chooseHashtag(tag)} className="mr-2 text-sm text-sky-400">#{tag} <span className="text-muted-foreground">{count}</span></button>)}</div>}
    <div className="flex gap-2"><Button variant="secondary" className="flex-1" onClick={()=>setShowSounds(!showSounds)}><Music2 className="mr-2 h-4 w-4"/>Add Sound</Button><Button variant="secondary" className="flex-1" onClick={()=>setShowTags(!showTags)}><Tag className="mr-2 h-4 w-4"/>Tag people</Button></div>
    {showSounds && <section className="space-y-2 rounded-xl border border-border p-3"><audio ref={soundPreviewAudio} src={soundPreviewUrl ?? undefined} onEnded={()=>setPreviewingSound(null)} className="hidden"/><div className="relative"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground"/><input value={soundSearch} onChange={e=>setSoundSearch(e.target.value)} placeholder="Search sounds" className="h-10 w-full rounded-md border border-input bg-background pl-9 pr-3 text-sm"/></div>{sounds.isLoading?"Loading sounds…":(sounds.data??[]).map(row=><div key={row.id} className="flex items-center gap-2"><Music2 className="h-5 w-5 text-sky-400"/><span className="min-w-0 flex-1 truncate text-sm">{row.sound_name}</span><Button size="sm" variant="secondary" onClick={()=>void previewSound(row)}>{previewingSound===row.id?"Playing":"Preview"}</Button><Button size="sm" onClick={()=>{setSoundId(row.id);setShowSounds(false);}}>Use Sound</Button></div>)}</section>}
    {showTags && <section className="space-y-2 rounded-xl border border-border p-3"><input value={tagSearch} onChange={e=>setTagSearch(e.target.value)} placeholder="Search username" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"/>{(people.data??[]).map(person=><button key={person.id} onClick={()=>setTagged(old=>old.some(p=>p.id===person.id)?old:[...old,person])} className="flex w-full items-center gap-2 rounded-lg p-2 text-left"><Avatar path={person.avatar_path} name={person.username} className="h-9 w-9"/><span className="flex-1 text-sm">@{person.username}{person.is_verified&&<VerifiedBadge className="ml-1 inline h-3.5 w-3.5"/>}</span><span className="text-xs text-sky-400">{tagged.some(p=>p.id===person.id)?"Tagged":"Tag"}</span></button>)}</section>}
    {tagged.length>0 && <div className="flex flex-wrap gap-2">{tagged.map(p=><button key={p.id} onClick={()=>setTagged(old=>old.filter(x=>x.id!==p.id))} className="rounded-full bg-sky-500/10 px-3 py-1 text-xs text-sky-400">@{p.username} ×</button>)}</div>}
    <section className="space-y-2 rounded-xl border border-border p-3"><p className="text-sm font-semibold">Volume</p><label className="block text-xs">Original video <input type="range" min="0" max="1" step=".05" value={originalVolume} onChange={e=>setOriginalVolume(Number(e.target.value))} className="w-full accent-sky-400"/></label><label className="block text-xs">Added sound <input type="range" min="0" max="1" step=".05" value={musicVolume} onChange={e=>setMusicVolume(Number(e.target.value))} className="w-full accent-sky-400"/></label></section>
    <Button onClick={()=>void postNow()} disabled={!file||upload?.status==="uploading"||upload?.status==="saving"} className="h-12 text-base font-semibold shadow-glow">Post</Button>
    <p className="text-center text-xs text-muted-foreground">Your video will upload in the background while you browse For You.</p>
  </div>;
}
