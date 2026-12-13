import { keccak256, TypedDataEncoder, verifyTypedData } from "ethers";
import { issueTypes, revokeTypes, readRecord } from "./certificate.js";

// Only this contract's logs are included. Read all data at one block height.
export async function ledger(ctx) {
  const { registry, provider, domain } = ctx;
  const head = await provider.getBlock("latest");
  const address = await registry.getAddress();
  const issuer = await registry.issuer({ blockTag: head.number });
  if (ctx.expectedIssuer && issuer !== ctx.expectedIssuer) {
    throw new Error("Issuer changed. Check the local chain and deployment.");
  }
  const logs = await provider.getLogs({ address, fromBlock: 0, toBlock: head.number });
  const rows = [];
  for (const log of logs) {
    const event = registry.interface.parseLog(log);
    if (!event || !["RegistryCreated", "Issued", "Revoked"].includes(event.name)) continue;
    const [block, prev, receipt, tx] = await Promise.all([
      provider.getBlock(log.blockNumber), provider.getBlock(log.blockNumber - 1),
      provider.getTransactionReceipt(log.transactionHash), provider.getTransaction(log.transactionHash),
    ]);
    if (!block || !prev || !receipt || !tx || receipt.status !== 1 ||
        block.hash !== log.blockHash || receipt.blockHash !== block.hash ||
        !block.transactions.includes(tx.hash) || block.parentHash !== prev.hash) {
      throw new Error("Inconsistent block or receipt. Refresh the chain data.");
    }
    const row = {
      action: event.name, number: block.number, time: block.timestamp,
      blockHash: block.hash, parentHash: block.parentHash, transaction: tx.hash,
      relayer: tx.from, gasUsed: receipt.gasUsed.toString(),
    };
    if (event.name === "RegistryCreated") {
      if (receipt.contractAddress !== address || event.args.university !== issuer) {
        throw new Error("Deployment does not match the expected registry.");
      }
    } else {
      const id = event.args.certId;
      const issue = event.name === "Issued";
      const types = issue ? issueTypes : revokeTypes;
      const data = issue ? { certId: id, docHash: event.args.docHash, issuedAt: event.args.issuedAt } :
        { certId: id, revokedAt: event.args.revokedAt };
      const call = registry.interface.parseTransaction({ data: tx.data });
      if (tx.to !== address || call?.name !== (issue ? "issue" : "revoke")) {
        throw new Error("Expected a direct registry transaction.");
      }
      const sig = call.args.sig;
      const signer = verifyTypedData(domain, types, data, sig);
      const record = await readRecord(registry, id, block.number);
      if (signer !== issuer || (issue && (record.docHash !== data.docHash || record.issuedAt !== data.issuedAt))) {
        throw new Error("The transaction does not agree with the signed record.");
      }
      Object.assign(row, {
        certId: id, storageKey: keccak256(id), docHash: record.docHash,
        issuedAt: Number(record.issuedAt), ...(issue ? {} : { revokedAt: Number(data.revokedAt) }),
        type: Object.keys(types)[0], digest: TypedDataEncoder.hash(domain, types, data),
        signer, signature: sig, statusAtBlockEnd: ["Absent","Active","Revoked"][Number(record.status)],
      });
    }
    rows.push(row);
  }
  if (!rows.length || rows[0].action !== "RegistryCreated") {
    throw new Error("No registry creation event found.");
  }
  if ((await provider.getBlock(head.number))?.hash !== head.hash) throw new Error("Chain changed during lookup.");
  return { chainId: domain.chainId.toString(), registry: address, issuer, name: domain.name,
    version: domain.version, head: head.number, headHash: head.hash, rows };
}
