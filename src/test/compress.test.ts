import { describe, expect, it } from "vitest";

import { targetSize } from "@/lib/compress";

describe("video compression size", () => {
  it("shrinks a tall phone video to 720 wide and keeps its shape", () => {
    expect(targetSize(1080, 1920)).toEqual({ width: 720, height: 1280 });
  });
  it("shrinks a wide video to 720 high", () => {
    expect(targetSize(3840, 2160)).toEqual({ width: 1280, height: 720 });
  });
  it("never enlarges a small video", () => {
    expect(targetSize(480, 854)).toEqual({ width: 480, height: 854 });
  });
});
