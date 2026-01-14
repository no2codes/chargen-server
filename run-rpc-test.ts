import { hc } from "npm:hono/client";
import type { app, RenderRequest } from "./src/api.ts";

const timeout = 10_000;
const client = hc<typeof app>("http://localhost:8080");

// Get status
const status = await client.api.char.status.$get();
console.log("Clients:", await status.json());

/* -------------------------------
   Shared Payload (typed)
-------------------------------- */

const basePayload = {
  command: "char",
  users: [
    {
      colorHair: 6697728,
      colorSkin: 15121555,
      colorEye: 6697728,
      colorTrim: 5398908,
      colorBase: 8556972,
      colorAccessory: 10027008,

      guild: "Test",
      gender: "M", // M or F for gender.
      name: "Test",

      hair: {
        name: "Test Hair",
        path: "hair/M/testHair.swf",
        gender: "M",
      },

      armor: {
        name: "Test Armor",
        path: "testArmor_skin.swf",
        link: "testArmor",
        category: null,
      },
      weapon: {
        name: "Test Weapon",
        path: "items/axes/testWeapon.swf",
        link: "",
        category: "Axe",
      },

      misc: null,
      helm: null,
      cape: {
        name: "Test Cape",
        path: "items/capes/testCape.swf",
        link: "TestCape",
        category: null,
      },
      pet: null,

      emote: "Idle",
      showNamePlate: true,
      showCosmetics: true,
      nameColor: 16747937,
    },
  ],
  settings: {
    frames: 1,
    scale: 5,
    transparent: false,
    resolution: 720,
    timeout: 60,
    fps: 24,
    logo: false,
    theme: null,
    format: "gif",
    commandId: 1,
  },
} satisfies RenderRequest;

/* -------------------------------
   Generate GIF
-------------------------------- */

async function genGif(number: number) {
  const signal = AbortSignal.timeout(timeout);
  console.time("genGif" + number);

  const payload: RenderRequest = {
    ...basePayload,
    settings: {
      ...basePayload.settings,
      format: "gif",
      frames: 100,
      resolution: 480,
    },
  };

  const resp = await client.api.char.gen.$post(
    { json: payload },
    { init: { signal } }
  );

  console.log(
    "Response status:",
    resp.status,
    "Debug(final frame msg):",
    resp.headers.get("x-debug")
  );

  if (resp.status !== 200) {
    console.error("Error response:", await resp.text());
    return;
  }

  console.log("Writing response to file...");
  await Deno.writeFile("test2.gif", resp.body!);
  console.timeEnd("genGif" + number);
}

/* -------------------------------
   Generate PNG
-------------------------------- */

async function genPng(number: number) {
  const signal = AbortSignal.timeout(timeout);
  console.time("genPng" + number);

  const payload: RenderRequest = {
    ...basePayload,
    settings: {
      ...basePayload.settings,
      format: "png",
      frames: 1,
      resolution: 720,
    },
  };

  const resp = await client.api.char.gen.$post(
    { json: payload },
    { init: { signal } }
  );

  console.log(
    "Response status:",
    resp.status,
    "Debug(final frame msg):",
    resp.headers.get("x-debug")
  );

  if (resp.status !== 200) {
    console.error("Error response:", await resp.text());
    return;
  }

  console.log("Writing response to file...");
  await Deno.writeFile("test2.png", resp.body!);
  console.timeEnd("genPng" + number);
}

await genGif(1);
await genPng(1);
Deno.exit(0);
