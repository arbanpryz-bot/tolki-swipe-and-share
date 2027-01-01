/** Keep only the previous video, current video and next three loaded. */
export function inPreloadWindow(index: number, activeIndex: number) {
  return index >= activeIndex - 1 && index <= activeIndex + 3;
}

/** Stop the outgoing video before React renders the next active card. */
export function stopOtherVideos(root: HTMLElement, activeSlot: Element | undefined) {
  for (const video of root.querySelectorAll("video")) {
    if (!activeSlot?.contains(video)) {
      video.pause();
      video.muted = true;
    }
  }
}

/** Release the decoder and cancel outstanding media requests when a card leaves the window. */
export function unloadVideo(video: HTMLVideoElement) {
  video.pause();
  video.muted = true;
  video.removeAttribute("src");
  video.load();
}
