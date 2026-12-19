import { approve } from "./directory.js";
import { getAddress, JsonRpcProvider } from "ethers";
import { deploy } from "./local.js";
import { chainId, rpcUrl } from "../shared/certificate.js";

if (!process.argv[2]) throw new Error("Usage: npm run deploy -- <public-university-address>");
const issuer = getAddress(process.argv[2]);
const provider = new JsonRpcProvider(rpcUrl);
try {
  if ((await provider.getNetwork()).chainId !== chainId) throw new Error("Expected local chain 31337.");
  const { domain } = await deploy(provider, issuer);
  await approve(provider, domain.verifyingContract, issuer);
  console.log("Registry and issuer link for the local app");
  console.log("http://127.0.0.1:5173/?registry=" + domain.verifyingContract + "&issuer=" + issuer);
} finally {
  provider.destroy();
}
