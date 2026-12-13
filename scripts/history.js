import { JsonRpcProvider } from "ethers";
import { artifact } from "./local.js";
import { rpcUrl, loadRegistry } from "../shared/certificate.js";
import { ledger } from "../shared/ledger.js";

const [address, issuer] = process.argv.slice(2);
if (!issuer) throw new Error("Usage: npm run history -- <registry> <issuer>");
const provider = new JsonRpcProvider(rpcUrl);
try {
  const ctx = await loadRegistry(provider, artifact().abi, address, issuer);
  console.log(JSON.stringify(await ledger(ctx),null,2));
} finally {
  provider.destroy();
}
