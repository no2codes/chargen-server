import { denoFfmpegSpawn } from "./ffmpeg.ts";
import { decompress } from "jsr:@nick/lz4";

import {
  createFrameReader,
  createFrameWriter,
  type MessageReader,
  type MessageWriter,
} from "./message.ts";

import { AsyncSet } from "./utils.ts";
import { debugLog, errorLog, infoLog } from "./debug.ts";

// Set to keep track of idle and busy clients
export const idleClients = new AsyncSet<Client>();
export const busyClients = new AsyncSet<Client>();
export let clientIdCounter = 0;

// Create a text encoder and decoder for text/JSON
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

/** encodeJson encodes data to JSON bytes */
function encodeJson(data: unknown): Uint8Array {
  const json = JSON.stringify(data);
  return textEncoder.encode(json);
}

/** Client  */
export type Client = {
  id: number;
  socket: Deno.Conn;
  messageReader: MessageReader;
  messageWriter: MessageWriter;

  frameWriter?: WritableStreamDefaultWriter<Uint8Array>;

  resolveFunction?: (debug: string) => void;
  rejectFunction?: (reason: unknown) => void;

  flashData: {
    name?: string;
    version?: string;
    reload?: string;
    relaodts?: number;
  } | null;

  destroyed?: boolean;
};

/** initClient initializes a client with a socket and message reader/writer */
function initClient(socket: Deno.Conn): Client {
  const id = clientIdCounter++;

  return {
    id,
    socket,
    messageReader: createFrameReader(socket),
    messageWriter: createFrameWriter(socket),
    flashData: null,
  };
}

/** clientInfo returns a string representation of the client */
function clientInfo(client: Client): string {
  return client.flashData?.name
    ? `${client.id} | ${client.flashData.name}`
    : `${client.id}`;
}

/** resetClient resets a client to idle state */
function resetClient(client: Client) {
  if (client.destroyed) return;

  // Set client to idle
  idleClients.add(client);
  busyClients.delete(client);

  // Reset client properties
  client.resolveFunction = undefined;
  client.frameWriter = undefined;

  // Log remaining clients
  debugLog(
    "Remaining clients:",
    "Idle clients:",
    idleClients.size,
    "|",
    "Busy clients:",
    busyClients.size
  );
}

/** destroyClient destroys a client and cleans up resources */
function destroyClient(client: Client) {
  if (client.destroyed) return;
  client.destroyed = true;

  // Remove client from idle and busy sets
  idleClients.delete(client);
  busyClients.delete(client);

  // Close socket
  try {
    client.socket?.close();
  } catch (err) {
    errorLog(`Error closing [${clientInfo(client)}]client's socket:`, err);
  }

  // Close process writer if it exists
  try {
    client.frameWriter?.abort();
  } catch (err) {
    errorLog(
      `Error aborting [${clientInfo(client)}]client's process writer:`,
      err
    );
  }

  // Log remaining clients
  debugLog(
    "Remaining clients:",
    "Idle clients:",
    idleClients.size,
    "|",
    "Busy clients:",
    busyClients.size
  );
}

/** handleConnection handles a new client connection */
async function handleConnection(socket: Deno.Conn) {
  const client = initClient(socket);
  resetClient(client);

  try {
    let frames = 0;
    for await (const { cmd, payload } of client.messageReader) {
      // Handle image frame
      if (cmd === 0) {
        await client.frameWriter?.write(decompress(payload));
        frames += 1;

        if (frames == 1) {
          infoLog(`Received first frame from [${clientInfo(client)}]client`);
        }
        continue;
      }

      // Handle end of image frames
      if (cmd === 1) {
        client.resolveFunction?.(textDecoder.decode(payload));
        client.frameWriter?.close();
        frames = 0;

        infoLog(`Received end of frames from [${clientInfo(client)}]client`);
        continue;
      }

      // Handle flash data
      if (cmd === 2) {
        const flashData = JSON.parse(textDecoder.decode(payload));
        client.flashData = flashData;

        infoLog(
          `Received flash data from [${clientInfo(client)}]client:`,
          flashData
        );
        continue;
      }

      debugLog("Unknown command:", cmd);
    }
  } catch (err) {
    errorLog(`Error in [${clientInfo(client)}]client:`, err);
    client.rejectFunction?.(err);
  } finally {
    infoLog(`[${clientInfo(client)}]Client disconnected`);
    destroyClient(client);
  }
}

/** Request single frame from client. Used for PNG.*/
export async function createSingleFrame(
  flashOptions: unknown,
  abortSignal?: AbortSignal
): Promise<{ result: Uint8Array; debug?: string }> {
  // Acquire an idle client or wait for one to become available
  const client = await idleClients.popAny(abortSignal);
  busyClients.add(client);

  infoLog(`Using [${clientInfo(client)}]client for single frame request`);

  try {
    // Check for abort signal
    abortSignal?.throwIfAborted();

    // Promise resolved/rejected by client worker
    const clientPromise = new Promise<string>((resolve, reject) => {
      client.resolveFunction = resolve;
      client.rejectFunction = reject;
    });

    // Promise that resolves with final Uint8Array when stream closes
    const framePromise = new Promise<Uint8Array>((resolve, reject) => {
      const chunks: Uint8Array[] = [];

      const stream = new WritableStream<Uint8Array>({
        write(chunk) {
          chunks.push(chunk);
        },
        close() {
          // Concatenate all chunks into one Uint8Array
          const total = chunks.reduce((n, c) => n + c.length, 0);
          const out = new Uint8Array(total);
          let offset = 0;
          for (const c of chunks) {
            out.set(c, offset);
            offset += c.length;
          }
          resolve(out);
        },
        abort(reason) {
          reject(reason);
        },
      });

      client.frameWriter = stream.getWriter();
    });

    // Write request to client
    await client.messageWriter.write({
      cmd: 0,
      payload: encodeJson(flashOptions),
    });

    // wait for first to complete, swallowing errors
    await Promise.race([
      clientPromise.catch(() => {}),
      framePromise.catch(() => {}),
    ]);

    // Check for abort signal
    abortSignal?.throwIfAborted();

    // Now get real values (or real errors)
    const [result, debug] = await Promise.all([framePromise, clientPromise]);
    return { result, debug };
  } catch (err) {
    destroyClient(client);
    throw new Error(String(err));
  } finally {
    // Resets if not destroyed
    resetClient(client);
  }
}

export async function createWithFfmpeg(
  ffmpegOptions: string[],
  flashOptions: unknown,
  abortSignal?: AbortSignal
): Promise<{ result: ArrayBuffer; debug?: string }> {
  // Acquire an idle client or wait for one to become available
  const client = await idleClients.popAny(abortSignal);
  busyClients.add(client);

  infoLog(`Using [${clientInfo(client)}]client for ffmpeg request`);

  // Spawn ffmpeg process
  const { process, stdout, stderr, stdin } = await denoFfmpegSpawn(
    ffmpegOptions
  );
  client.frameWriter = stdin.getWriter();

  try {
    // Check for abort signal
    abortSignal?.throwIfAborted();

    // Promise that rejects on abort
    const abortPromise = new Promise<void>((resolve) => {
      abortSignal?.addEventListener("abort", () => resolve(), {
        once: true,
      });
    });

    // Promise resolved/rejected by client worker
    const clientPromise = new Promise<string>((resolve, reject) => {
      client.resolveFunction = resolve;
      client.rejectFunction = reject;
    });

    // FFmpeg execution
    const ffmpegPromise = (async () => {
      // Wait for process stderr and stdout
      const [err, out] = await Promise.all([
        new Response(stderr).text(),
        new Response(stdout).arrayBuffer(),
      ]);

      if (out.byteLength === 0) {
        throw new Error("No output from ffmpeg: " + err);
      }

      return out;
    })();

    // Write request to client
    await client.messageWriter.write({
      cmd: 0,
      payload: encodeJson(flashOptions),
    });

    // wait for first to complete, swallowing errors
    await Promise.race([
      clientPromise.catch(() => {}),
      ffmpegPromise.catch(() => {}),
      abortPromise.catch(() => {}),
    ]);

    // Check for abort signal
    abortSignal?.throwIfAborted();

    // Now get real values (or real errors)
    const [result, debug] = await Promise.all([ffmpegPromise, clientPromise]);
    return { result, debug };
  } catch (err) {
    destroyClient(client);
    throw new Error(String(err));
  } finally {
    // Resets if not destroyed
    resetClient(client);

    // Cleanup ffmpeg process
    try {
      process.kill();
    } catch {
      // ignore
    }
  }
}

// Create a server that accepts connections and handles them
export async function createChargenServer(
  port = 5588,
  hostname = "0.0.0.0",
  onListen?: () => void
) {
  const listener = Deno.listen({ port, hostname });
  onListen?.();

  try {
    for await (const conn of listener) {
      infoLog("Chargen client connected", conn.remoteAddr.hostname);
      handleConnection(conn);
    }
  } catch (err) {
    errorLog("Chargen server error:", err);
  } finally {
    listener.close();
  }
}
