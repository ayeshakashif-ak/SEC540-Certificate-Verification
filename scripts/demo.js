import { readFileSync } from "node:fs";
import { Wallet, TypedDataEncoder, verifyTypedData } from "ethers";
import { ledger } from "../shared/ledger.js";
import { simulation, deploy } from "./local.js";
import {
  issueTypes, revokeTypes, signIssue, submitIssue, signRevoke, submitRevoke,
  newId, verifyCertificate,
} from "../shared/certificate.js";

const original = readFileSync("fixtures/original.pdf");
const modified = readFileSync("fixtures/modified.pdf");
const issuer = Wallet.createRandom();
const chain = await simulation();
try {
  const ctx = await deploy(chain.provider, issuer.address);
  const { registry, domain, relayer } = ctx;
  console.log("Local chain", domain.chainId.toString(), "• Registry", domain.verifyingContract);
  console.log("Authorized university", await registry.issuer());
  console.log("Transaction relayer  ", await relayer.getAddress());

  async function relay(signed, types, submit) {
    const { record, signature } = signed;
    const digest = TypedDataEncoder.hash(domain, types, record);
    console.log("\n" + Object.keys(types)[0], "EIP-712 digest", digest);
    console.log("Recovered signer", verifyTypedData(domain, types, record, signature));
    const receipt = await (await submit(registry, signed)).wait();
    console.log("Block",receipt.blockNumber,"hash",receipt.blockHash);
    console.log("Transaction", receipt.hash, "• Gas", receipt.gasUsed.toString());
  }

  const issued = await signIssue(ctx, issuer, original);
  const { certId: id, issuedAt } = issued.record;
  console.log("Certificate ID", id);
  console.log("Issue time", new Date(Number(issuedAt) * 1000).toISOString());
  await relay(issued, issueTypes, submitIssue);
  async function show(label, certId, pdf) {
    const { status, hash } = await verifyCertificate(registry, certId, pdf);
    console.log(label, "• SHA-256", hash, "→", status);
  }
  await show("Original PDF", id, original);
  await show("Edited PDF", id, modified);
  await show("Fresh ID", newId(), original);
  await relay(await signRevoke(ctx, issuer, id), revokeTypes, submitRevoke);
  await show("Original PDF after revocation", id, original);
  const snapshot = await ledger(ctx);
  for (const row of snapshot.rows) {
    console.log("Block", row.number, row.action, "• hash", row.blockHash, "• parent", row.parentHash);
  }
} finally {
  await chain.close();
}
