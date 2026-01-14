import { Hono } from "npm:hono";
import { zValidator } from "npm:@hono/zod-validator";
import { ZodError } from "npm:zod";

import { z } from "npm:zod";

import { Client } from "./chargen.ts";

import {
  busyClients,
  createSingleFrame,
  createWithFfmpeg,
  idleClients,
} from "./chargen.ts";
import {
  framesToGifBuffer,
  framesToMp4Buffer,
  framesToWebpBuffer,
} from "./ffmpeg.ts";
import { debugLog, debugReadable, infoLog } from "./debug.ts";

/* ---------- RenderSettings ---------- */

export const RenderSettingsSchema = z.object({
  frames: z.number().int().positive().min(1).default(120),
  scale: z.number().positive().default(6),
  transparent: z.boolean().default(false),
  resolution: z.number().int().positive().default(720),
  timeout: z.number().int().positive().default(60),
  fps: z.number().int().positive().default(24),
  logo: z.boolean().default(false),
  theme: z.string().nullable().default(null),
  format: z.enum(["gif", "png", "webp", "mp4"]).default("gif"),
  commandId: z.number().int().default(0),
});

export type RenderSettings = z.infer<typeof RenderSettingsSchema>;

/* ---------- Equipment ---------- */

export const EquipmentSchema = z.object({
  name: z.string().nullable().optional(),
  path: z.string().nullable().optional(),
  link: z.string().nullable().optional(),
  category: z.string().nullable().optional(),
});

export type Equipment = z.infer<typeof EquipmentSchema>;

/* ---------- Hair ---------- */

export const HairSchema = z.object({
  name: z.string().nullable().optional(),
  path: z.string().nullable().optional(),
  gender: z.string().nullable().optional(),
});

export type Hair = z.infer<typeof HairSchema>;

/* ---------- CharacterData ---------- */

export const CharacterDataSchema = z.object({
  colorHair: z.number().optional(),
  colorSkin: z.number().optional(),
  colorEye: z.number().optional(),
  colorTrim: z.number().optional(),
  colorBase: z.number().optional(),
  colorAccessory: z.number().optional(),

  guild: z.string().optional(),
  gender: z.string().optional(),

  hairFile: z.string().optional(),
  hairName: z.string().optional(),
  hair: HairSchema.nullable().optional(),

  name: z.string().optional(),

  armor: EquipmentSchema.nullable().optional(),
  weapon: EquipmentSchema.nullable().optional(),
  weaponoff: EquipmentSchema.nullable().optional(),
  helm: EquipmentSchema.nullable().optional(),
  cape: EquipmentSchema.nullable().optional(),
  pet: EquipmentSchema.nullable().optional(),
  misc: EquipmentSchema.nullable().optional(),
});

export type CharacterData = z.infer<typeof CharacterDataSchema>;

/* ---------- CharacterDataExtended ---------- */

export const CharacterDataExtendedSchema = CharacterDataSchema.extend({
  background: z.string().optional(), // "Not supported/added yet" but allowed
  dual_wield: z.boolean().optional(),
  emote: z.string().default("idle"),
  showNamePlate: z.boolean().default(true),
  showCosmetics: z.boolean().default(true),
  nameColor: z.number().default(0xffffff),
}).passthrough(); // allow [key: string]: unknown

export type CharacterDataExtended = z.infer<typeof CharacterDataExtendedSchema>;

/* ---------- Wrapper: { users, settings } ---------- */

export const RenderRequestSchema = z.object({
  command: z.enum(["char", "chargen", "display-item", "char-preview"]),
  users: z.array(CharacterDataExtendedSchema),
  settings: RenderSettingsSchema,
});

export type RenderRequest = z.infer<typeof RenderRequestSchema>;

// ---------- Mime types ---------- //
export const mimeTypes: Record<string, string> = {
  gif: "image/gif",
  png: "image/png",
  webp: "image/webp",
  mp4: "video/mp4",
};

const charApi = new Hono()
  .get("/status", (c) => {
    // Pads numbers like 3 → "03"
    const pad = (n: number) => (n < 10 ? "0" + n : "" + n);

    // Convert UNIX ms → "HH:MM:SS" countdown
    const countdown = (target: number) => {
      const diff = Math.max(0, target - Date.now());
      const s = Math.floor(diff / 1000);
      const h = Math.floor(s / 3600);
      const m = Math.floor((s % 3600) / 60);
      return `${pad(h)}:${pad(m)}:${pad(s % 60)}`;
    };

    // Decorate client with countdown if reloadAt exists
    const decorate = (client: Client) => ({
      id: client.id,
      flashData: client.flashData
        ? {
            ...client.flashData,
            countdown: client.flashData.reloadAt
              ? countdown(client.flashData.reloadAt)
              : undefined,
          }
        : null,
    });

    return c.json({
      idleClientsCount: idleClients.size,
      busyClientsCount: busyClients.size,
      idleClients: [...idleClients.set].map(decorate),
      busyClients: [...busyClients.set].map(decorate),
    });
  })
  .post("/debug", async (c) => {
    await debugLog(await c.req.text());
    return c.text("OK");
  })
  .get("/debug", async (c) => {
    const lines = Number(c.req.query("lines")) || undefined;
    const readable = await debugReadable(lines);

    return c.body(readable, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
      },
    });
  })
  .post("/gen", zValidator("json", RenderRequestSchema), async (c) => {
    const body = c.req.valid("json");
    infoLog("Received generation request", await c.req.text());

    let filters!: string[];
    switch (body.settings.format) {
      case "gif":
        filters = framesToGifBuffer();
        break;
      case "webp":
        filters = framesToWebpBuffer();
        //"yuva420p"
        //body.settings.fps
        //body.settings.scale
        break;
      case "mp4":
        filters = framesToMp4Buffer(
          body.settings.fps,
          body.settings.resolution,
          "fast",
          "yuv420p"
        );
        break;
      case "png":
        break; // no-op
      default:
        return c.text("Unsupported format", 400);
    }

    // Single PNG frame
    if (body.settings.format === "png") {
      if (body.settings.frames !== 1) {
        return c.text("PNG format only supports single frame", 400);
      }

      const { result, debug } = await createSingleFrame(
        body,
        AbortSignal.any([
          c.req.raw.signal,
          AbortSignal.timeout(body.settings.timeout * 1000),
        ])
      );

      // Set debug message in response header
      c.header("X-Debug", debug);

      // Set content type based on the type parameter
      c.header("Content-Type", "image/png");
      c.header("Cache-Control", "no-store");
      c.header("Pragma", "no-cache");
      c.header("Expires", "0");

      return c.body(result);
    }

    // FFMPEG if frames >= 1
    if (body.settings.frames >= 1) {
      const { result, debug } = await createWithFfmpeg(
        filters,
        body,
        AbortSignal.any([
          c.req.raw.signal,
          AbortSignal.timeout(body.settings.timeout * 1000),
        ])
      );

      // Set debug message in response header
      c.header("X-Debug", debug);

      // Set content type based on the type parameter
      c.header("Content-Type", mimeTypes[body.settings.format]);
      c.header("Cache-Control", "no-store");
      c.header("Pragma", "no-cache");
      c.header("Expires", "0");

      return c.body(result);
    }

    // Unsupported combination
    return c.text("Unsupported combination of frames and format", 400);
  });

export const app = new Hono().route("/api/char", charApi);

// Create a server that accepts connections and handles them
export function createApiServer(
  port?: number,
  hostname?: string,
  listeningListener?: () => void
) {
  // Start the server
  Deno.serve(
    {
      port: port,
      hostname: hostname,
    },
    app.fetch
  );

  // If successfully started, call the listeningListener
  if (listeningListener) {
    listeningListener();
  }
}
