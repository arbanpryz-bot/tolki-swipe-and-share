// Videos are shrunk on the phone before upload so they load faster for everyone.
const MAX_SHORT_SIDE = 720;
const SKIP_BELOW_BYTES = 3 * 1024 * 1024;

/** Output size: short side at most 720, same shape, even numbers, never enlarged. */
export function targetSize(width: number, height: number, maxShortSide = MAX_SHORT_SIDE) {
  const scale = Math.min(1, maxShortSide / Math.min(width, height));
  const even = (n: number) => Math.max(2, Math.round((n * scale) / 2) * 2);
  return { width: even(width), height: even(height) };
}

/** Returns a smaller MP4, or the original file when it cannot be made smaller on this device. */
export async function compressVideo(file: File, onProgress?: (fraction: number) => void): Promise<File> {
  if (file.size < SKIP_BELOW_BYTES || typeof VideoEncoder === "undefined") return file;
  try {
    const { ALL_FORMATS, BlobSource, BufferTarget, Conversion, Input, Mp4OutputFormat, Output, QUALITY_MEDIUM } =
      await import("mediabunny");
    const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
    const track = await input.getPrimaryVideoTrack();
    if (!track) return file;
    const target = new BufferTarget();
    const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target });
    const conversion = await Conversion.init({
      input,
      output,
      video: {
        ...targetSize(track.displayWidth, track.displayHeight),
        fit: "contain",
        codec: "avc",
        bitrate: QUALITY_MEDIUM,
      },
      audio: { codec: "aac", bitrate: 96_000 },
      showWarnings: false,
    });
    if (!conversion.isValid) return file;
    if (onProgress) conversion.onProgress = (fraction) => onProgress(fraction);
    await conversion.execute();
    const buffer = target.buffer;
    if (!buffer || buffer.byteLength >= file.size) return file;
    return new File([buffer], file.name.replace(/\.[^.]*$/, "") + ".mp4", { type: "video/mp4" });
  } catch {
    return file;
  }
}
