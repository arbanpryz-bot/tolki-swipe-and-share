import { useEffect, useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, RotateCcw, X } from "lucide-react";
import { getUploadState, subscribeUpload, retryPostUpload, dismissUpload } from "@/lib/uploadQueue";
import { Button } from "@/components/ui/button";

export function UploadProgressBanner() {
  const upload = useSyncExternalStore(subscribeUpload, getUploadState, getUploadState);
  const qc = useQueryClient();
  useEffect(() => {
    if (upload?.status !== "success") return;
    void qc.invalidateQueries({ queryKey: ["feed"] });
    const timer = window.setTimeout(() => dismissUpload(), 6000);
    return () => window.clearTimeout(timer);
  }, [upload?.status, qc]);
  if (!upload) return null;
  return <div className="absolute inset-x-3 top-14 z-40 rounded-xl border border-sky-400/40 bg-black/90 p-3 text-white shadow-xl backdrop-blur">
    <div className="flex items-center gap-3">
      <video src={upload.preview} muted playsInline className="h-12 w-10 rounded-md bg-neutral-800 object-cover"/>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2 text-xs font-semibold">
          <span className="truncate">{upload.status === "success" ? "Posted successfully ✓" : upload.status === "failed" ? "Upload failed — tap retry" : upload.status === "saving" ? "Finishing post…" : "Posting…"}</span>
          <span className="tabular-nums text-sky-300">{upload.progress}%</span>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/15"><div className="h-full rounded-full bg-sky-400 transition-[width]" style={{width:`${upload.progress}%`}}/></div>
        {upload.status === "failed" && <p className="mt-2 max-h-24 overflow-y-auto whitespace-normal break-words text-xs leading-relaxed text-red-300">{upload.error || "No error details were returned. Check the browser console for the Supabase response."}</p>}
      </div>
      {upload.status === "failed" && <Button size="icon" onClick={()=>void retryPostUpload().then(()=>qc.invalidateQueries({queryKey:["feed"]})).catch(()=>undefined)} aria-label="Retry upload"><RotateCcw className="h-4 w-4"/></Button>}
      {upload.status === "success" && <CheckCircle2 className="h-5 w-5 text-sky-400"/>}
      {upload.status === "success" && <button onClick={dismissUpload} aria-label="Dismiss"><X className="h-4 w-4"/></button>}
    </div>
  </div>;
}
