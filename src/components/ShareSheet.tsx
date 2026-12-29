import { Check, Copy, Download, Flag, Loader2, MessageCircle, Share2, X } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { useMediaUrl, type FeedItem } from "@/lib/data";
import { recordDownload, submitReport, usePublicSettings } from "@/lib/settings";
import { cn } from "@/lib/utils";

const REASONS = ["Spam", "Inappropriate", "Harassment or bullying", "Misinformation", "Something else"];

export const videoLink = (id: string) => `${window.location.origin}/home?v=${id}`;

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  }
}

async function readWithProgress(
  res: Response,
  onProgress: (percent: number) => void,
): Promise<Blob> {
  const total = Number(res.headers.get("content-length")) || 0;
  if (!res.body) return res.blob();
  const reader = res.body.getReader();
  const chunks: BlobPart[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value as unknown as BlobPart);
      loaded += value.byteLength;
      if (total > 0) onProgress(Math.min(99, Math.round((loaded / total) * 100)));
    }
  }
  onProgress(100);
  return new Blob(chunks, { type: res.headers.get("content-type") || "video/mp4" });
}

async function saveFile(blob: Blob, fileName: string) {
  const file = new File([blob], fileName, { type: blob.type || "video/mp4" });
  // Phones that support the Web Share API with files open the system "Save to…" sheet.
  if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: fileName });
      return;
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") throw e;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

type Props = { item: FeedItem; userId: string; onClose: () => void };

/** Share menu for a video: Copy Link, WhatsApp, Download Video and Report. */
export function ShareSheet({ item, userId, onClose }: Props) {
  const signed = useMediaUrl("videos", item.storagePath);
  const src = item.videoUrl ?? signed;
  const { data: settings } = usePublicSettings(item.userId);
  const [mode, setMode] = useState<"menu" | "report">("menu");
  const [copied, setCopied] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [downloaded, setDownloaded] = useState(false);
  const [reported, setReported] = useState(false);
  const busy = useRef(false);

  // My own videos are always downloadable; others follow the creator's Allow Downloads setting.
  const canDownload = !item.userId || item.userId === userId || settings?.allowDownloads !== false;
  const link = videoLink(item.id);

  async function copy() {
    const ok = await copyText(link);
    if (!ok) {
      toast.error("Could not copy the link");
      return;
    }
    setCopied(true);
    toast.success("Link copied");
    window.setTimeout(() => setCopied(false), 1500);
  }

  function whatsapp() {
    const text = `${item.caption || `@${item.username} on TOLKI`}\n${link}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
  }

  async function download() {
    if (busy.current) return;
    if (!src) {
      toast.error("Video is still loading. Try again in a moment.");
      return;
    }
    if (!canDownload) {
      toast.error("Downloads are turned off for this video");
      return;
    }
    busy.current = true;
    setProgress(0);
    try {
      const res = await fetch(src);
      if (!res.ok) throw new Error(`Download failed (${res.status})`);
      const blob = await readWithProgress(res, setProgress);
      const fileName = `tolki-${item.username}-${item.id.slice(0, 8)}.mp4`;
      await saveFile(blob, fileName);
      await recordDownload(item.id);
      setDownloaded(true);
      toast.success("Downloaded");
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") {
        setProgress(null);
      } else {
        console.error(e);
        setProgress(null);
        toast.error("Download failed. Check your connection and try again.");
      }
    } finally {
      busy.current = false;
    }
  }

  async function report(reason: string) {
    try {
      await submitReport(item.id, reason);
      setReported(true);
      toast.success("Report sent");
    } catch {
      toast.error("Could not send the report. Try again.");
    }
  }

  const row =
    "flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-medium hover:bg-secondary disabled:opacity-50";

  return (
    <div className="fixed inset-0 z-[60] mx-auto flex max-w-md items-end bg-black/60" role="dialog" aria-modal="true" aria-label="Share video">
      <button type="button" aria-label="Close share menu" onClick={onClose} className="absolute inset-0 h-full w-full" />
      <div className="relative z-10 w-full rounded-t-2xl border-t border-border bg-card p-3 pb-6 shadow-2xl">
        <div className="flex items-center justify-between px-1 pb-2">
          <p className="text-sm font-semibold">
            {mode === "report" ? "Report this video" : `Share @${item.username}`}
          </p>
          <button type="button" aria-label="Close" onClick={onClose} className="grid h-8 w-8 place-items-center rounded-full">
            <X className="h-5 w-5" />
          </button>
        </div>

        {mode === "report" ? (
          reported ? (
            <p className="px-3 py-4 text-sm text-muted-foreground">
              Thanks — this report was sent to the Tolki team.
            </p>
          ) : (
            <ul className="space-y-1">
              {REASONS.map((reason) => (
                <li key={reason}>
                  <button type="button" onClick={() => report(reason)} className={row}>
                    <Flag className="h-5 w-5 text-primary" />
                    {reason}
                  </button>
                </li>
              ))}
            </ul>
          )
        ) : (
          <div className="space-y-1">
            <button type="button" onClick={copy} className={row}>
              {copied ? <Check className="h-5 w-5 text-primary" /> : <Copy className="h-5 w-5" />}
              {copied ? "Link copied" : "Copy Link"}
            </button>
            <button type="button" onClick={whatsapp} className={row}>
              <MessageCircle className="h-5 w-5 text-green-500" />
              WhatsApp
            </button>
            <button
              type="button"
              onClick={download}
              disabled={progress !== null || downloaded || !canDownload}
              aria-label="Download Video"
              className={row}
            >
              {progress !== null ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : downloaded ? (
                <Check className="h-5 w-5 text-primary" />
              ) : (
                <Download className="h-5 w-5" />
              )}
              <span className="min-w-0 flex-1">
                {progress !== null
                  ? `Downloading… ${progress}%`
                  : downloaded
                    ? "Downloaded"
                    : canDownload
                      ? "Download Video"
                      : "Downloads off for this video"}
              </span>
            </button>
            {progress !== null && (
              <div className="mx-3 h-1.5 overflow-hidden rounded-full bg-secondary" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
                <div className="h-full bg-primary transition-all" style={{ width: `${progress}%` }} />
              </div>
            )}
            <button
              type="button"
              onClick={() => setMode("report")}
              className={cn(row, "text-muted-foreground")}
            >
              <Flag className="h-5 w-5" />
              Report
            </button>
          </div>
        )}
        <div className="mt-2 flex items-center gap-2 px-3 pt-2 text-xs text-muted-foreground">
          <Share2 className="h-3.5 w-3.5" />
          {compactId(link)}
        </div>
      </div>
    </div>
  );
}

function compactId(link: string) {
  try {
    const url = new URL(link);
    return `${url.host}/home?v=${url.searchParams.get("v")?.slice(0, 8) ?? ""}…`;
  } catch {
    return link;
  }
}

/** Upload-free helper so the sheet does not depend on a storage client being signed in. */
export const shareSheetReady = typeof supabase === "object";
