import { createInterface } from "node:readline";
import { readFileSync } from "node:fs";
import { JsonRpcProvider, Wallet } from "ethers";
import { deploy } from "./local.js";
import { chainId, rpcUrl, signIssue, signRevoke, submitIssue, submitRevoke, verifyCertificate } from "../shared/certificate.js";
import { ledger } from "../shared/ledger.js";

const provider = new JsonRpcProvider(rpcUrl, undefined, {cacheTimeout:-1});
const help = "issue <PDF path> | verify <ID> <PDF path> | revoke <ID> | history | exit";
const pdf = path => readFileSync(path.replace(/^"(.+)"$/, "$1"));
async function run() {
  if ((await provider.getNetwork()).chainId !== chainId) throw new Error("Expected chain 31337.");
  // Keep this wallet off the RPC node. Only the local relayer pays for transactions.
  const signer = Wallet.createRandom();
  const ctx = await deploy(provider, signer.address);
  const registry = ctx.registry;
  console.log("University", signer.address);
  console.log("Registry", ctx.domain.verifyingContract);
  console.log("Verifier link http://127.0.0.1:5173/?registry=" + ctx.domain.verifyingContract + "&issuer=" + signer.address + "&view=verify");
  console.log("Keep this process open to retain signing access. Commands:");
  console.log(help);
  const input = createInterface({input:process.stdin, output:process.stdout, crlfDelay:Infinity});
  input.setPrompt("issuer> ");
  if (process.stdin.isTTY) input.prompt();
  for await (const line of input) {
    const [command, ...parts] = line.trim().split(/\s+/);
    try {
      if (command === "exit") break;
      if (command === "issue" && parts.length) {
        const signed = await signIssue(ctx,signer,pdf(parts.join(" ")));
        const receipt = await (await submitIssue(registry,signed)).wait();
        console.log("Issued",signed.record.certId);
        console.log("SHA-256",signed.record.docHash,"issuedAt",String(signed.record.issuedAt));
        console.log("Block",receipt.blockNumber,"transaction",receipt.hash,"gas",String(receipt.gasUsed));
      } else if (command === "revoke" && parts.length === 1) {
        const signed = await signRevoke(ctx,signer,parts[0]);
        const receipt = await (await submitRevoke(registry,signed)).wait();
        console.log("Revoked",signed.record.certId,"revokedAt",String(signed.record.revokedAt));
        console.log("Block",receipt.blockNumber,"transaction",receipt.hash,"gas",String(receipt.gasUsed));
      } else if (command === "verify" && parts.length >= 2) {
        const result = await verifyCertificate(registry, parts.shift(), pdf(parts.join(" ")));
        console.log("Result",result.status);
      } else if (command === "history") {
        console.log(JSON.stringify(await ledger(ctx),null,2));
      } else console.log(help);
    } catch (error) {
      console.error("Command failed:",error.shortMessage ?? error.message);
    }
    if (process.stdin.isTTY) input.prompt();
  }
  input.close();
}

try { await run(); }
catch (error) { console.error("Check that npm run lab is running.",error.shortMessage ?? error.message); process.exitCode=1; }
finally { provider.destroy(); }
