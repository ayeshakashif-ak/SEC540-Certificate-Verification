import { persistentNode } from "./chain.js";
import { createServer } from "vite";

const host = "127.0.0.1";
const node = await persistentNode();
let app;
try {
  if (!process.argv.includes("--chain-only")) {
    app = await createServer({ server: { host, port: 5173, strictPort: true } });
    await app.listen();
    app.printUrls();
  }
  console.log("Leave this terminal open. Press Ctrl+C to stop the lab. Saved blocks restore on restart.");
  await new Promise(resolve => {
    process.once("SIGINT", resolve);
    process.once("SIGTERM", resolve);
  });
} finally {
  await app?.close();
  await node.close();
}
