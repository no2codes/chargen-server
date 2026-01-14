import { createApiServer } from "./src/api.ts";
import { createChargenServer } from "./src/chargen.ts";
import { infoLog } from "./src/debug.ts";

function startApiServer() {
  const port = Number(Deno.env.get("API_PORT")) || 8080;
  const hostname = Deno.env.get("API_HOSTNAME") || "0.0.0.0";

  createApiServer(port, hostname, () => {
    infoLog("API server started on port:", hostname, port);
  });
}

function startChargenServer() {
  const port = Number(Deno.env.get("CHARGEN_PORT")) || 4444;
  const hostname = Deno.env.get("CHARGEN_HOSTNAME") || "0.0.0.0";

  createChargenServer(port, hostname, () => {
    infoLog("Chargen server started on port:", hostname, port);
  });
}

const children: Deno.ChildProcess[] = [];

async function startLoaders() {
  const loaderCount = Number(Deno.env.get("LOADER_COUNT")) || 1;
  infoLog(`Starting loaders: ${loaderCount}`);

  for (let i = 0; i < loaderCount; i++) {
    const child = new Deno.Command("deno", {
      args: ["task", "dev-client"],
      stdout: "inherit",
      stderr: "inherit",
    }).spawn();

    children.push(child);
    infoLog(`Loader #${i} started (pid: ${child.pid})`);
  }
}

if (import.meta.main) {
  startApiServer();
  startChargenServer();
  startLoaders();
}
