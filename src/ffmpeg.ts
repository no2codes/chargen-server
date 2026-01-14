/** Returns filter string for ffmpeg. */
export type FilterCallback = (fps: number, scale: number) => string;

/** Generates single pallete. * Which is applied to all frames.
 */
export function filterSingle(fps: number, scale: number): string {
  return `[0:v] fps=${fps},scale=${scale}:-1,split [a][b];[a] palettegen [p];[b][p] paletteuse`;
}

/** Generate new pallette per frame. */
export function filterAll(fps: number, scale: number): string {
  return `[0:v] fps=${fps},scale=${scale}:-1,split [a][b];[a] palettegen=stats_mode=single [p];[b][p] paletteuse=new=1`;
}

/** Generates ffmpeg spawn arguments. */
export function ffmpegSpawnArgs(outArgs: string[]): string[] {
  return [
    // Yes to all
    "-y",

    // From stdin
    "-f",
    "image2pipe",

    // End of input
    "-i",
    "-",

    // Arguments
    ...outArgs,

    // Pipe to stdout
    "pipe:1",
  ];
}

/** Converts frame to gif buffer. */
export function framesToGifBuffer(
  filter: FilterCallback = filterSingle,
  fps: number = 24,
  scale: number = 720
): string[] {
  return ffmpegSpawnArgs(["-filter_complex", filter(fps, scale), "-f", "gif"]);
}

/** Converts frame to webp buffer. */
export function framesToWebpBuffer(
  fps = 24,
  quality = 100,
  compression = 5,
  maxPixels = 1080 // max width or height in pixels
): string[] {
  const args: string[] = [
    "-threads",
    "0",

    // Image pipe timing
    "-framerate",
    String(fps),

    // Explicit RGBA input
    "-pix_fmt",
    "rgba",
  ];

  // Clamp largest dimension to maxPixels
  if (maxPixels > 0) {
    args.push(
      "-vf",
      `scale='if(gt(iw,ih),${maxPixels},-2)':'if(gt(ih,iw),${maxPixels},-2)'`
    );
  }

  if (quality >= 100) {
    // TRUE lossless
    args.push("-lossless", "1", "-compression_level", String(compression));
  } else {
    // Lossy with alpha
    args.push(
      "-lossless",
      "0",
      "-quality",
      String(quality),
      "-compression_level",
      String(compression)
    );
  }

  args.push("-f", "webp");

  return ffmpegSpawnArgs(args);
}

/** Converts frames to MP4 buffer via ffmpeg. */
export function framesToMp4Buffer(
  fps: number = 24,
  resolution: number = 480,
  preset: "ultrafast" | "fast" | "medium" | "slow" = "fast",
  pix_fmt: "yuv420p" | "yuva420p" | "rgba" = "yuv420p"
): string[] {
  return [
    // More analysis for smoother input detection
    "-analyzeduration",
    "100000000",
    "-probesize",
    "100000000",

    // Input from STDIN
    "-f",
    "image2pipe",

    // Frame rate
    "-framerate",
    String(fps),

    // Input ends here
    "-i",
    "-",

    // Encoding preset
    "-preset",
    preset,

    // Scaling
    "-vf",
    `scale=${resolution}:-1`,

    // Pixel format
    "-pix_fmt",
    pix_fmt,

    // Output format (matching your Go "ismv")
    "-f",
    "ismv",

    // Output to STDOUT
    "pipe:1",
  ];
}

/** bunFfmpegSpawn spawns ffmpeg process with given args. */
export function denoFfmpegSpawn(args: string[]): {
  process: Deno.ChildProcess;
  stdout: ReadableStream<Uint8Array>;
  stderr: ReadableStream<Uint8Array>;
  stdin: WritableStream<Uint8Array>;
} {
  const command = new Deno.Command("ffmpeg", {
    args: args,
    stdout: "piped",
    stderr: "piped",
    stdin: "piped",
  });

  const process = command.spawn();

  return {
    process,
    stdout: process.stdout,
    stderr: process.stderr,
    stdin: process.stdin,
  };
}
