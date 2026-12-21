import { Contract, ContractFactory, keccak256, getAddress, hexlify, isHexString, randomBytes, sha256, ZeroHash } from "ethers";

export const issueTypes = { Certificate: [
  { name: "certId", type: "bytes32" },
  { name: "docHash", type: "bytes32" },
  { name: "issuedAt", type: "uint64" },
] };
export const revokeTypes = { Revocation: [
  { name: "certId", type: "bytes32" },
  { name: "revokedAt", type: "uint64" },
] };

export function signingDomain(chainId, verifyingContract) {
  return { name: "CertRegistry", version: "3", chainId, verifyingContract };
}

export function newId() {
  return hexlify(randomBytes(32));
}

export function checkId(id) {
  if (!isHexString(id, 32) || id === ZeroHash) {
    throw new Error("Enter the full nonzero certificate ID (0x and 64 hex digits).");
  }
  return id;
}

export function docHash(bytes) {
  // A header check catches accidental file selections. Hash the original buffer unchanged.
  if (!(bytes instanceof Uint8Array) || bytes.length < 6 ||
      String.fromCharCode(...bytes.subarray(0, 5)) !== "%PDF-") {
    throw new Error("Choose a PDF with a %PDF- header.");
  }
  return sha256(bytes);
}

export class DuplicateDocument extends Error {
  constructor(id) {
    super("This PDF is already registered. No new ID was created.\nExisting certificate ID: " + id);
    this.existingId = id;
  }
}

export async function signIssue(ctx, signer, bytes) {
  // Both the browser and CLI must finish this lookup before creating an ID.
  const hash = docHash(bytes);
  const existingId = await ctx.registry.certificateIdByHash(hash);
  if (existingId !== ZeroHash) throw new DuplicateDocument(existingId);
  const block = await ctx.provider.getBlock("latest");
  const record = { certId: newId(), docHash: hash, issuedAt: BigInt(block.timestamp) };
  const signature = await signer.signTypedData(ctx.domain, issueTypes, record);
  return { record, signature };
}

export function submitIssue(registry, { record, signature }) {
  return registry.issue(record.certId, record.docHash, record.issuedAt, signature);
}

// Decode the contract enum. Only the contract determines the result.
const statusNames = ["NotFound", "Valid", "Mismatch", "Revoked"];
export async function verifyCertificate(registry, id, bytes) {
  return verifyHash(registry, id, docHash(bytes));
}

export async function verifyHash(registry, id, hash) {
  const provider = registry.runner.provider;
  const block = await provider.getBlock("latest");
  const code = await registry.verify(checkId(id), hash, { blockTag: block.number });
  if ((await provider.getBlock(block.number))?.hash !== block.hash) {
    throw new Error("Chain changed during verification. Check again.");
  }
  const status = statusNames[Number(code)];
  if (!status) throw new Error("Unexpected registry response.");
  return { status, hash, blockNumber: block.number, blockHash: block.hash };
}

export function readRecord(registry, id, blockTag = "latest") {
  return registry.records(keccak256(checkId(id)), { blockTag });
}

export async function signRevoke(ctx, signer, certId) {
  const { status } = await readRecord(ctx.registry, certId);
  if (status === 0n) throw new Error("Unknown certificate ID.");
  if (status === 2n) throw new Error("Already revoked.");
  const { timestamp } = await ctx.provider.getBlock("latest");
  const record = { certId, revokedAt: BigInt(timestamp) };
  const signature = await signer.signTypedData(ctx.domain, revokeTypes, record);
  return { record, signature };
}

export function submitRevoke(registry, { record, signature }) {
  return registry.revoke(record.certId, record.revokedAt, signature);
}

export const rpcUrl = "http://127.0.0.1:8545";
export const chainId = 31337n;

export async function deployRegistry(provider, artifact, issuerAddress) {
  const relayer = await provider.getSigner(0);
  const factory = new ContractFactory(artifact.abi, artifact.bytecode, relayer);
  const registry = await factory.deploy(issuerAddress);
  await registry.waitForDeployment();
  const domain = signingDomain((await provider.getNetwork()).chainId, await registry.getAddress());
  return { provider, registry, relayer, domain, expectedIssuer: getAddress(issuerAddress) };
}

// Low-level consistency checks only. Employer clients must also consult the directory.
export async function loadRegistry(provider, abi, address, issuer) {
  const network = await provider.getNetwork();
  if (network.chainId !== chainId) throw new Error("Expected local chain 31337.");
  const registry = new Contract(getAddress(address), abi, provider);
  if (await provider.getCode(address) === "0x") throw new Error("Registry missing. Check the address or restart the lab.");
  if (await registry.issuer() !== getAddress(issuer)) throw new Error("The configured issuer does not match this registry.");
  const domain = signingDomain(network.chainId, getAddress(address));
  const actual = await registry.eip712Domain();
  if (actual.name !== domain.name || actual.version !== domain.version ||
      actual.chainId !== domain.chainId || actual.verifyingContract !== domain.verifyingContract) {
    throw new Error("Registry domain mismatch. Deploy the current version.");
  }
  return { provider, registry, domain, expectedIssuer: getAddress(issuer) };
}
