import { ContractFactory, getAddress, keccak256 } from "ethers";
import { chainId, loadRegistry } from "./certificate.js";

// Only the operator CLI writes the directory. A link is a lookup key, never an approval.
export async function inspectDeployment(provider, artifact, address, issuer) {
  const ctx = await loadRegistry(provider, artifact.abi, address, issuer);
  const registry = ctx.domain.verifyingContract;
  const accounts = await provider.send("eth_accounts", []);
  if (accounts.some(account => getAddress(account) === ctx.expectedIssuer)) {
    throw new Error("Use an independent university key. Hardhat development accounts are public.");
  }
  const events = await ctx.registry.queryFilter(ctx.registry.filters.RegistryCreated(), 0);
  const expected = await new ContractFactory(artifact.abi, artifact.bytecode).getDeployTransaction(ctx.expectedIssuer);
  if (events.length !== 1) throw new Error("Expected one registry deployment.");
  const [receipt, tx] = await Promise.all([events[0].getTransactionReceipt(), events[0].getTransaction()]);
  if (tx.to !== null || tx.data !== expected.data || receipt.contractAddress !== registry || receipt.status !== 1) {
    throw new Error("Unexpected registry deployment code or constructor.");
  }
  return {
    registry, issuer: ctx.expectedIssuer, chainId: String(chainId),
    codeHash: keccak256(await provider.getCode(registry)),
    deploymentBlock: receipt.blockNumber, deploymentHash: receipt.blockHash
  };
}

export async function trustedRegistry(provider, abi, address, issuer, directory) {
  const entry = directory.find(item => item.chainId === String(chainId) &&
    item.registry === getAddress(address) && item.issuer === getAddress(issuer));
  if (!entry) throw new Error("Unapproved registry or issuer. Check with the university operator.");
  const ctx = await loadRegistry(provider, abi, entry.registry, entry.issuer);
  const [code, block] = await Promise.all([
    provider.getCode(entry.registry), provider.getBlock(entry.deploymentBlock)
  ]);
  if (keccak256(code) !== entry.codeHash || block?.hash !== entry.deploymentHash) {
    throw new Error("This deployment differs from the approved registry.");
  }
  return ctx;
}
