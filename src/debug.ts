import { tailLine } from "https://deno.land/x/tail_lines/mod.ts";

/** timestamp for logging */
function timestamp() {
  const d = new Date();
  const pad = (n: number) => n.toString().padStart(2, "0");

  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ` +
    `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/** debug log function */
export async function debugLog(...args: unknown[]) {
  const out = args.map((a) => typeof a === "string" ? a : JSON.stringify(a))
    .join(" ");

  const line = `[${timestamp()}][debug]: ${out}`;

  console.log(line);

  await Deno.writeTextFile("debug.log", line + "\n", {
    append: true,
    create: true,
  });
}

/** error log function */
export async function errorLog(...args: unknown[]) {
  const out = args.map((a) => typeof a === "string" ? a : JSON.stringify(a))
    .join(" ");

  const line = `[${timestamp()}][error]: ${out}`;

  console.error(line);

  await Deno.writeTextFile("debug.log", line + "\n", {
    append: true,
    create: true,
  });
}

/** info log function */
export async function infoLog(...args: unknown[]) {
  const out = args.map((a) => typeof a === "string" ? a : JSON.stringify(a))
    .join(" ");

  const line = `[${timestamp()}][info]: ${out}`;

  console.info(line);

  await Deno.writeTextFile("debug.log", line + "\n", {
    append: true,
    create: true,
  });
}

/** debug readable stream for api */
export async function debugReadable(
  maxLines?: number,
): Promise<ReadableStream> {
  if (!maxLines) {
    const file = await Deno.open("debug.log", { read: true });
    return file.readable;
  }

  const stream = new ReadableStream({
    async start(controller) {
      const lines = await tailLine("debug.log", maxLines);
      const enc = new TextEncoder();

      for (const line of lines) {
        controller.enqueue(enc.encode(line + "\n"));
      }

      controller.close();
    },
  });

  return stream;
}

// Clear debug log on startup
await Deno.writeTextFile("debug.log", "");
