import { directory } from "./scripts/directory.js";

function serveDirectory(server) {
  server.middlewares.use("/trusted-registries.json", (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", "application/json");
    if (req.method !== "GET") {
      res.writeHead(405).end();
      return;
    }
    try {
      res.end(JSON.stringify(directory()));
    } catch {
      res.writeHead(503).end();
    }
  });
}
export default {
  plugins: [{ name: "local-directory", configureServer: serveDirectory, configurePreviewServer: serveDirectory }]
};
