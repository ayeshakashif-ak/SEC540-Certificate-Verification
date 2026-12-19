import { Transaction, toBeHex } from "ethers";
import { hooks, network } from "hardhat";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { initState, stateDir, save } from "./state.js";

// Hardhat's simulated EVM is volatile. Rebuild the same auto-mined blocks
// before accepting RPC traffic. The journal contains public transactions only.
export async function persistentNode() {
  initState();
  const file = join(stateDir, "chain.json");
  const fresh = !existsSync(file);
  const journal = fresh ? {
    version: 1, initialDate: new Date(Math.floor(Date.now()/1000)*1000).toISOString(), blocks: []
  } : JSON.parse(readFileSync(file, "utf8"));
  if (journal.version !== 1 || !Array.isArray(journal.blocks)) throw new Error("Invalid lab journal.");
  let provider;
  hooks.registerHandlers("network", {
    async newConnection(context, next) {
      const connection = await next(context);
      provider = connection.provider;
      return connection;
    }
  });
  const node = await network.createServer({
    network: "hardhatMainnet",
    override: { initialDate: journal.initialDate, throwOnTransactionFailures: false }
  }, "127.0.0.1", 8545);
  const rpc = (method, ...params) => provider.request({ method, params });
  const head = () => rpc("eth_getBlockByNumber", "latest", false);
  const genesis = (await head()).hash;
  if (fresh) journal.genesis = genesis;
  if (journal.genesis !== genesis) throw new Error("Genesis mismatch. Check the lab version and backup.");
  for (const [i, entry] of journal.blocks.entries()) {
    await rpc("evm_setNextBlockTimestamp", Number(entry.timestamp));
    const hash = await rpc("eth_sendRawTransaction", entry.raw);
    const block = await head();
    if (hash !== entry.tx || block.hash !== entry.hash || Number(block.number) !== i+1) {
      throw new Error("Cannot restore block " + (i+1) + ". Check the journal and Hardhat version.");
    }
  }
  let queue = Promise.resolve(), failed = false;
  const relayer = (await rpc("eth_accounts"))[0].toLowerCase();
  const reads = /^(eth_(get\w+|accounts|blockNumber|call|chainId|estimateGas|feeHistory|gasPrice|maxPriorityFeePerGas|syncing)|net_version|web3_clientVersion)$/;
  hooks.registerHandlers("network", {
    async onRequest(context, connection, req, next) {
      if (failed) throw new Error("Journal unavailable. Stop and restore the lab.");
      if (reads.test(req.method)) return next(context, connection, req);
      // The clients always use Hardhat account 0 and standard, non-blob transactions.
      // No administrative resets, impersonation or manual mining on the journaled RPC.
      const txRequest = req.params?.[0];
      if (req.method !== "eth_sendTransaction" || txRequest?.from?.toLowerCase() !== relayer ||
          ![0, 1, 2].includes(Number(txRequest.type ?? 2)) || txRequest.authorizationList ||
          txRequest.blobVersionedHashes || txRequest.blobs) {
        throw new Error("Unsupported RPC method or transaction for this persistent lab.");
      }
      // Serialize auto-mining and commit the block before acknowledging a write.
      const task = queue.then(async () => {
        if (failed) throw new Error("Journal unavailable.");
        const response = await next(context, connection, req);
        if (response.error) return response;
        const tx = response.result;
        try {
          const block = await head();
          if (Number(block.number) !== journal.blocks.length + 1 || block.transactions[0] !== tx) {
            throw new Error("Expected one auto-mined transaction.");
          }
          const raw = serialize(await rpc("eth_getTransactionByHash", tx));
          journal.blocks.push({ tx, raw, timestamp: block.timestamp, hash: block.hash });
          save(file, journal);
          return response;
        } catch (error) {
          failed = true;
          console.error("Lab halted. Could not persist a block.", error.message);
          throw error;
        }
      });
      queue = task.catch(() => {});
      return task;
    }
  });
  await node.listen();
  if (fresh) save(file, journal);
  console.log("Local Ethereum ready at block", journal.blocks.length, "· State folder", stateDir);
  return { async close() { await node.close(); await queue; } };
}

function serialize(tx) {
  const type = Number(tx.type);
  const signed = Transaction.from({
    type, chainId: BigInt(tx.chainId ?? 31337), nonce: Number(tx.nonce), gasLimit: tx.gas,
    to: tx.to, value: tx.value, data: tx.input,
    ...(type < 2 ? { gasPrice: tx.gasPrice } :
      { maxFeePerGas: tx.maxFeePerGas, maxPriorityFeePerGas: tx.maxPriorityFeePerGas }),
    ...(type ? { accessList: tx.accessList } : {}),
    signature: { r: toBeHex(tx.r, 32), s: toBeHex(tx.s, 32), v: Number(tx.v) }
  });
  if (signed.hash !== tx.hash) throw new Error("Transaction encoding mismatch.");
  return signed.serialized;
}
