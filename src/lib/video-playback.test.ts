import { describe, expect, it, vi } from "vitest";
import { inPreloadWindow, stopOtherVideos, unloadVideo } from "./video-playback";

describe("feed media window", () => {
  it("loads exactly previous one, current, and next three", () => {
    expect(Array.from({ length: 10 }, (_, i) => i).filter(i => inPreloadWindow(i, 4))).toEqual([3, 4, 5, 6, 7]);
  });
  it("does not load distant videos at the start of the feed", () => {
    expect(Array.from({ length: 8 }, (_, i) => i).filter(i => inPreloadWindow(i, 0))).toEqual([0, 1, 2, 3]);
  });
  it("immediately pauses and mutes every video except the current slot", () => {
    const root = document.createElement("div");
    root.innerHTML = '<div><video></video></div><div><video></video></div>';
    const videos = root.querySelectorAll("video");
    const old = videos[0]; const current = videos[1];
    if (!old || !current) throw new Error("Missing test videos");
    const oldPause = vi.spyOn(old, "pause").mockImplementation(() => {});
    const currentPause = vi.spyOn(current, "pause").mockImplementation(() => {});
    stopOtherVideos(root, root.children[1]);
    expect(oldPause).toHaveBeenCalledOnce();
    expect(old.muted).toBe(true);
    expect(currentPause).not.toHaveBeenCalled();
  });
  it("cancels media requests and releases distant video sources", () => {
    const video = document.createElement("video"); video.src = "/clip.mp4";
    const pause = vi.spyOn(video, "pause").mockImplementation(() => {});
    const load = vi.spyOn(video, "load").mockImplementation(() => {});
    unloadVideo(video);
    expect(pause).toHaveBeenCalledOnce();
    expect(video.muted).toBe(true);
    expect(video.hasAttribute("src")).toBe(false);
    expect(load).toHaveBeenCalledOnce();
  });
});
