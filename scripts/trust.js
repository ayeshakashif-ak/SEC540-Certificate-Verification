import { JsonRpcProvider } from "ethers";
import { rpcUrl } from "../shared/certificate.js";
import { approve } from "./directory.js";
const [address, issuer] = process.argv.slice(2);
if (!issuer) throw new Error("Use npm run trust -- <verified registry> <verified issuer>");
const provider = new JsonRpcProvider(rpcUrl);
try {
  await approve(provider, address, issuer);
  console.log("Approved local deployment", address, "for issuer", issuer);
} finally {
  provider.destroy();
}
