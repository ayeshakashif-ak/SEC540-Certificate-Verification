import { rename } from "node:fs/promises";
import { build, preview } from "vite";
import { persistentNode } from "./chain.js";

// Separate bundles and origins keep university controls and browser storage
// out of the verifier portal. Both pages use the same approved directory.
const portals = [
  { name: "University", entry: "index.html", port: 5173 },
  { name: "Verifier", entry: "verifier.html", port: 5174 },
];
const flag = name => process.argv.includes(name);
const servers = [];
let node;
try {
  if (!flag("--web-only") && !flag("--build-only")) node = await persistentNode();
  if (!flag("--chain-only")) {
    for (const { name, entry, port } of portals) {
      const outDir = "dist/" + name.toLowerCase();
      await build({ logLevel: flag("--build-only") ? "info" : "warn",
        build: { outDir, copyPublicDir: false, rollupOptions: { input: entry } } });
      if (entry !== "index.html") await rename(outDir + "/" + entry, outDir + "/index.html");
      if (!flag("--build-only")) {
        const options = { host: "127.0.0.1", port, strictPort: true, cors: false };
        servers.push(await preview({ appType: "mpa", build: { outDir }, preview: options }));
      }
    }
  }
  if (!flag("--build-only")) {
    if (servers.length) {
      for (const { name, port } of portals) console.log(name + " portal http://127.0.0.1:" + port + "/");
    }
    console.log("Leave this terminal open. Press Ctrl+C to stop the lab.");
    await new Promise(resolve => {
      process.once("SIGINT", resolve);
      process.once("SIGTERM", resolve);
    });
  }
} finally {
  for (const server of servers) await server.close();
  await node?.close();
}
