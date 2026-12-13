import { readFileSync } from "node:fs";
import { JsonRpcProvider } from "ethers";
import { artifact } from "./local.js";
import { rpcUrl, loadRegistry, verifyCertificate } from "../shared/certificate.js";

const [address, issuer, id, path] = process.argv.slice(2);
if (!path) throw new Error("Usage: npm run verify -- <registry> <issuer> <id> <file.pdf>");
const provider = new JsonRpcProvider(rpcUrl);
try {
  const { registry } = await loadRegistry(provider, artifact().abi, address, issuer);
  const result = await verifyCertificate(registry, id, readFileSync(path));
  console.log("SHA-256", result.hash);
  console.log(result.status);
} finally {
  provider.destroy();
}
