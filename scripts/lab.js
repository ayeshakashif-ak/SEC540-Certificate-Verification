import { network } from "hardhat";
import { createServer } from "vite";

const host = "127.0.0.1";
const node = await network.createServer("hardhatMainnet", host, 8545);
await node.listen();
let app;
try {
  app = await createServer({ server: { host, port: 5173, strictPort: true } });
  await app.listen();
  app.printUrls();
  console.log("Leave this terminal open. Press Ctrl+C to stop the lab and clear the chain.");
  await new Promise(resolve => {
    process.once("SIGINT", resolve);
    process.once("SIGTERM", resolve);
  });
} finally {
  await app?.close();
  await node.close();
}
