import { createInterface } from "node:readline";
import { existsSync, readFileSync } from "node:fs";
import { Writable } from "node:stream";
import { join } from "node:path";
import { JsonRpcProvider, Wallet } from "ethers";
import { deploy } from "./local.js";
import { approve, openRegistry } from "./directory.js";
import { initState, save, stateDir } from "./state.js";
import { protect, recover } from "../shared/keys.js";
import { chainId, rpcUrl, signIssue, signRevoke, submitIssue, submitRevoke, verifyCertificate } from "../shared/certificate.js";
import { ledger } from "../shared/ledger.js";

const provider = new JsonRpcProvider(rpcUrl, undefined, {cacheTimeout:-1});
const help = "issue <PDF path> | verify <ID> <PDF path> | revoke <ID> | history | exit";
const pdf = path => readFileSync(path.replace(/^"(.+)"$/, "$1"));

// No passphrase in shell arguments, environment, terminal echo or command history.
let muted = true;
const output = new Writable({
  write(chunk, encoding, done) {
    if (!muted) process.stdout.write(chunk);
    done();
  }
});
const input = createInterface({
  input: process.stdin, output, terminal: !!process.stdin.isTTY, historySize: 0, crlfDelay: Infinity
});
const lines = input[Symbol.asyncIterator]();
async function secret(prompt) {
  process.stdout.write(prompt);
  const line = await lines.next();
  process.stdout.write("\n");
  if (line.done) throw new Error("Passphrase required.");
  return line.value;
}

async function account() {
  initState();
  const file = join(stateDir, "issuer.json");
  if (existsSync(file)) {
    const { registry, issuer, encrypted } = JSON.parse(readFileSync(file, "utf8"));
    const ctx = await openRegistry(provider, registry, issuer);
    const signer = await recover(JSON.stringify(encrypted), await secret("Unlock passphrase: "), issuer);
    return { ctx, signer };
  }
  const signer = Wallet.createRandom();
  const encrypted = await protect(signer, await secret("New passphrase (12+ characters): "), await secret("Repeat passphrase: "));
  const ctx = await deploy(provider, signer.address);
  const registry = ctx.domain.verifyingContract;
  save(file, { registry, issuer: signer.address, encrypted: JSON.parse(encrypted) });
  await approve(provider, registry, signer.address);
  console.log("Back up the encrypted issuer file separately:", file);
  return { ctx, signer };
}

async function run() {
  if ((await provider.getNetwork()).chainId !== chainId) throw new Error("Expected chain 31337.");
  const { ctx, signer } = await account();
  muted = false;
  const registry = ctx.registry.connect(await provider.getSigner(0));
  console.log("University", signer.address);
  console.log("Registry", ctx.domain.verifyingContract);
  console.log("Verifier link http://127.0.0.1:5173/?registry=" + ctx.domain.verifyingContract + "&issuer=" + signer.address + "&view=verify");
  console.log(help);
  input.setPrompt("issuer> ");
  if (process.stdin.isTTY) input.prompt();
  for await (const line of lines) {
    const [command, ...parts] = line.trim().split(/\s+/);
    try {
      if (command === "exit") break;
      await openRegistry(provider, ctx.domain.verifyingContract, signer.address);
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
        console.log("Result",result.status,"at block",result.blockNumber);
      } else if (command === "history") {
        console.log(JSON.stringify(await ledger(ctx),null,2));
      } else console.log(help);
    } catch (error) {
      console.error("Command failed:",error.shortMessage ?? error.message);
    }
    if (process.stdin.isTTY) input.prompt();
  }
}

try { await run(); }
catch (error) { console.error("Check that npm run lab is running.",error.shortMessage ?? error.message); process.exitCode=1; }
finally { input.close(); provider.destroy(); }
