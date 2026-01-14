// run-mock-client.ts
import { Buffer } from "node:buffer";
import { compress as lz4Compress } from "jsr:@nick/lz4";
import { createCanvas } from "jsr:@gfx/canvas";
import type { RenderRequest } from "./src/api.ts";

import {
  createFrameReader,
  createFrameWriter,
  type MessageReader,
  type MessageWriter,
} from "./src/message.ts";

/* ---------- Client ---------- */

export type Client = {
  socket: Deno.Conn;
  messageReader: MessageReader;
  messageWriter: MessageWriter;
};

function initClient(socket: Deno.Conn): Client {
  console.log("Client Connected");
  return {
    socket,
    messageReader: createFrameReader(socket),
    messageWriter: createFrameWriter(socket),
  };
}

function renderOverlayPng(
  req: RenderRequest,
  frameIndex: number,
  totalFrames: number
): Uint8Array {
  const size = req.settings.resolution;
  const width = size;
  const height = size;

  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");

  // Background
  if (!req.settings.transparent) {
    ctx.fillStyle = "#0f0f13";
    ctx.fillRect(0, 0, width, height);
  }

  const padX = 24;
  let y = 40;

  // Title
  ctx.fillStyle = "#ffffff";
  ctx.font = "24px sans-serif";
  ctx.fillText("Mock Render Frame", padX, y);
  y += 30;

  // Frame counter (only thing changing per frame)
  ctx.fillStyle = "#b9ffc8";
  ctx.font = "16px sans-serif";
  ctx.fillText(`Frame ${frameIndex + 1} / ${totalFrames}`, padX, y);
  y += 28;

  // Info block
  ctx.fillStyle = "#ffffff";
  ctx.font = "16px sans-serif";

  const line = (label: string, value: string | number | boolean | null) => {
    ctx.fillText(`${label}: ${value}`, padX, y);
    y += 22;
  };

  line("Command", req.command);
  line("Users", req.users.length);
  line("Frames", req.settings.frames);
  line("Format", req.settings.format);
  line("Resolution", req.settings.resolution);
  line("FPS", req.settings.fps);
  line("Scale", req.settings.scale);
  line("Transparent", req.settings.transparent);

  // Footer (optional)
  ctx.fillStyle = "#888";
  ctx.font = "12px sans-serif";
  ctx.fillText(`commandId=${req.settings.commandId}`, padX, height - 16);

  return canvas.encode("png");
}

async function launch() {
  const conn = await Deno.connect({
    hostname: "127.0.0.1",
    port: 4444,
  });

  const { messageReader, messageWriter } = initClient(conn);

  for await (const { cmd, payload } of messageReader) {
    const req = JSON.parse(new TextDecoder().decode(payload)) as RenderRequest;

    console.log("Received request", cmd, {
      command: req.command,
      users: req.users.length,
      frames: req.settings.frames,
      format: req.settings.format,
      resolution: req.settings.resolution,
    });

    const framesToSend = req.settings.frames;

    for (let i = 0; i < framesToSend; i++) {
      const pngBytes = renderOverlayPng(req, i, framesToSend);
      const compressed = lz4Compress(pngBytes);
      await messageWriter.write({ cmd: 0x00, payload: compressed });
    }

    await messageWriter.write({
      cmd: 0x01,
      payload: new TextEncoder().encode(`Done with ${framesToSend} frames`),
    });

    console.log("Done sending frames");
  }
}

launch();
