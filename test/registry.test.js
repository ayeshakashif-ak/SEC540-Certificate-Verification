import { test, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Wallet, ZeroAddress, ZeroHash } from "ethers";
import { simulation, deploy } from "../scripts/local.js";
import {
  readRecord, loadRegistry, signRevoke, submitRevoke, docHash, newId, signIssue, submitIssue, verifyCertificate, issueTypes, revokeTypes,
} from "../shared/certificate.js";

const original = readFileSync("fixtures/original.pdf");
const modified = readFileSync("fixtures/modified.pdf");
const issuer = Wallet.createRandom();
let chain, ctx, registry;
before(async () => {
  chain = await simulation();
});
beforeEach(async () => {
  // Each test can now issue the same synthetic fixture once in its own registry.
  ctx = await deploy(chain.provider, issuer.address);
  registry = ctx.registry;
});
after(async () => { await chain?.close(); });

async function register(pdf = original) {
  const signed = await signIssue(ctx, issuer, pdf);
  const receipt = await (await submitIssue(registry, signed)).wait();
  assert.equal(receipt.status, 1);
  return signed;
}

test("01 • Original PDF is Valid after a different account relays issuance", async () => {
  assert.notEqual(await ctx.relayer.getAddress(), issuer.address);
  const { record } = await register();
  const stored = await readRecord(registry, record.certId);
  assert.equal(stored.docHash, docHash(original));
  assert.equal(stored.issuedAt, record.issuedAt);
  assert.equal((await verifyCertificate(registry, record.certId, original)).status, "Valid");
});

test("02 • Modified grade is Mismatch", async () => {
  const { record } = await register();
  assert.equal((await verifyCertificate(registry, record.certId, modified)).status, "Mismatch");
});

test("04 • Unknown ID is NotFound", async () => {
  assert.equal((await verifyCertificate(registry, newId(), original)).status, "NotFound");
});

async function expectError(target, call, name) {
  // Static calls execute the same Solidity guards and expose the revert data.
  await assert.rejects(call, error => {
    const data = error.data ?? error.info?.error?.data?.data ?? error.info?.error?.data;
    assert.equal(target.interface.parseError(data)?.name, name, error.message);
    return true;
  });
}

function attempt(target, { record: r, signature }) {
  return target.issue.staticCall(r.certId, r.docHash, r.issuedAt, signature);
}

test("05 • Relayer cannot authorize issuance with its own signature", async () => {
  const bad = await signIssue(ctx, ctx.relayer, original);
  await expectError(registry, attempt(registry, bad), "WrongSigner");
  assert.equal((await readRecord(registry, bad.record.certId)).issuedAt, 0n);
});

test("06 • Newly signed replacement under an existing ID is rejected", async () => {
  const issued = await register();
  const record = { ...issued.record, docHash: docHash(modified) };
  const signature = await issuer.signTypedData(ctx.domain, issueTypes, record);
  await expectError(registry, attempt(registry, { record, signature }), "DuplicateId");
  assert.equal((await readRecord(registry, record.certId)).docHash, docHash(original));
});

test("07 • Exact issuance replay is rejected", async () => {
  const issued = await register();
  await expectError(registry, attempt(registry, issued), "DuplicateId");
});

test("03 • Revoked for matching bytes, Mismatch for a different file", async () => {
  const { record } = await register();
  const signed = await signRevoke(ctx, issuer, record.certId);
  await (await submitRevoke(registry, signed)).wait();
  assert.equal((await verifyCertificate(registry, record.certId, original)).status, "Revoked");
  assert.equal((await verifyCertificate(registry, record.certId, modified)).status, "Mismatch");
});

test("08 • A different key cannot revoke a valid record", async () => {
  const { record: { certId } } = await register();
  const bad = await signRevoke(ctx, Wallet.createRandom(), certId);
  await expectError(registry, registry.revoke.staticCall(certId, bad.record.revokedAt, bad.signature), "WrongSigner");
  assert.equal((await readRecord(registry, certId)).status, 1n);
});

async function checkDomains(source, target) {
  // Use the SAME issuer, ID, hash and issue time. Isolate the domain difference.
  const signed = await signIssue(source, issuer, original);
  const { record } = signed;
  const id = record.certId;
  const targetRegistry = target.registry;
  await expectError(targetRegistry, attempt(targetRegistry, signed), "WrongSigner");
  await (await submitIssue(source.registry, signed)).wait();
  const signature = await issuer.signTypedData(target.domain, issueTypes, record);
  await (await submitIssue(targetRegistry, { record, signature })).wait();
  const revoke = await signRevoke(source, issuer, id);
  await expectError(targetRegistry, targetRegistry.revoke.staticCall(id, revoke.record.revokedAt, revoke.signature), "WrongSigner");
  const local = await signRevoke(target, issuer, id);
  await (await submitRevoke(targetRegistry, local)).wait();
  assert.equal((await readRecord(targetRegistry, id)).status, 2n);
  assert.equal((await readRecord(source.registry, id)).status, 1n);
}

test("09a • Other contract address rejects both signatures on the same chain", async () => {
  const target = await deploy(chain.provider, issuer.address);
  assert.notEqual(ctx.domain.verifyingContract, target.domain.verifyingContract);
  assert.equal(ctx.domain.chainId, target.domain.chainId);
  await checkDomains(ctx, target);
});

test("09b • Other chain rejects both signatures at the same contract address", async t => {
  const first = await simulation();
  t.after(() => first.close());
  const second = await simulation("otherChain");
  t.after(() => second.close());
  const a = await deploy(first.provider, issuer.address);
  const b = await deploy(second.provider, issuer.address);
  assert.equal(a.domain.verifyingContract, b.domain.verifyingContract);
  assert.notEqual(a.domain.chainId, b.domain.chainId);
  // Synchronize block time so the timestamp guard cannot cause a false positive.
  const timestamp = Math.max(...await Promise.all([a,b].map(async x =>
    (await x.provider.getBlock("latest")).timestamp))) + 1;
  for (const x of [a,b]) await x.provider.send("evm_mine", [timestamp]);
  await checkDomains(a, b);
});

test("10 • Repeated revocation and re-issuance after revocation fail", async () => {
  const issued = await register();
  const id = issued.record.certId;
  const signed = await signRevoke(ctx, issuer, id);
  await (await submitRevoke(registry, signed)).wait();
  await expectError(registry, registry.revoke.staticCall(id, signed.record.revokedAt, signed.signature), "AlreadyRevoked");
  await expectError(registry, attempt(registry, issued), "DuplicateId");
});

test("A Certificate signature cannot serve as a Revocation signature or vice versa", async () => {
  const { record, signature } = await register();
  await expectError(registry, registry.revoke.staticCall(record.certId, record.issuedAt, signature), "WrongSigner");
  const other = await signIssue(ctx, issuer, modified);
  other.signature = await issuer.signTypedData(ctx.domain, revokeTypes, {certId:other.record.certId, revokedAt:other.record.issuedAt});
  await expectError(registry, attempt(registry, other), "WrongSigner");
});

test("Changing any signed field invalidates the signature", async () => {
  const { record, signature } = await signIssue(ctx, issuer, original);
  for (const edit of [{ certId: newId() }, { docHash: docHash(modified) }, { issuedAt: record.issuedAt - 1n }]) {
    await expectError(registry, attempt(registry, { record: { ...record, ...edit }, signature }), "WrongSigner");
  }
});

test("Invalid time, empty ID and revoking unknown IDs are rejected", async () => {
  const signed = await signIssue(ctx, issuer, original);
  const { record } = signed;
  for (const issuedAt of [0n, record.issuedAt + 86400n]) {
    await expectError(registry, attempt(registry, { ...signed, record: { ...record, issuedAt } }), "InvalidTime");
  }
  await expectError(registry, attempt(registry, { ...signed, record: { ...record, certId: ZeroHash } }), "InvalidId");
  const missing = { certId: newId(), revokedAt: record.issuedAt };
  const sig = await issuer.signTypedData(ctx.domain, revokeTypes, missing);
  await expectError(registry, registry.revoke.staticCall(missing.certId, missing.revokedAt, sig), "UnknownId");
});

test("OpenZeppelin rejects malformed and high-s signatures", async () => {
  const { Signature, toBeHex, concat } = await import("ethers");
  const signed = await signIssue(ctx, issuer, original);
  const { r, s, v } = Signature.from(signed.signature);
  // Construct a negative test vector using the standard secp256k1 order.
  const order = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
  const highS = concat([r, toBeHex(order - BigInt(s), 32), toBeHex(v === 27 ? 28 : 27)]);
  await expectError(registry, attempt(registry, { ...signed, signature: highS }), "ECDSAInvalidSignatureS");
  await expectError(registry, attempt(registry, { ...signed, signature: "0x" }), "ECDSAInvalidSignatureLength");
});

test("Even a transaction from the authorized address needs a valid signature", async () => {
  const eoa = await chain.provider.getSigner(0);
  const local = await deploy(chain.provider, await eoa.getAddress());
  const bad = await signIssue(local, Wallet.createRandom(), original);
  await expectError(local.registry, attempt(local.registry, bad), "WrongSigner");
  const good = await signIssue(local, eoa, original);
  await (await submitIssue(local.registry, good)).wait();
  const revoke = await signRevoke(local, Wallet.createRandom(), good.record.certId);
  await expectError(local.registry, local.registry.revoke.staticCall(good.record.certId, revoke.record.revokedAt, revoke.signature), "WrongSigner");
});

test("A revocation for another record cannot be substituted", async () => {
  const a = await register();
  const b = await register(modified);
  const revoke = await signRevoke(ctx, issuer, a.record.certId);
  await expectError(registry, registry.revoke.staticCall(b.record.certId, revoke.record.revokedAt, revoke.signature), "WrongSigner");
});

test("Verifier refuses a missing registry or unexpected university", async () => {
  const { provider, domain } = ctx;
  const abi = registry.interface.fragments;
  await assert.rejects(loadRegistry(provider, abi, domain.verifyingContract, Wallet.createRandom().address), /issuer/);
  await assert.rejects(loadRegistry(provider, abi, ZeroAddress, issuer.address), /missing/);
});

test("Revocation time is authenticated and constrained to issuance through the current block", async () => {
  const {record: {certId, issuedAt}} = await register();
  const {record,signature} = await signRevoke(ctx,issuer,certId);
  await expectError(registry, registry.revoke.staticCall(certId, record.revokedAt - 1n, signature), "WrongSigner");
  for (const revokedAt of [issuedAt - 1n, record.revokedAt + 86400n]) {
    const sig = await issuer.signTypedData(ctx.domain, revokeTypes, {certId,revokedAt});
    await expectError(registry, registry.revoke.staticCall(certId, revokedAt, sig), "InvalidTime");
  }
  assert.equal((await readRecord(registry, certId)).status, 1n);
});

test("Storage uses Keccak-256 of the raw random ID and preserves the original record", async () => {
  const {keccak256} = await import("ethers");
  const {record} = await register();
  const key = keccak256(record.certId);
  assert.equal(await registry.recordKey(record.certId), key);
  assert.equal((await registry.records(record.certId)).status, 0n);
  const signed = await signRevoke(ctx,issuer,record.certId);
  await (await submitRevoke(registry,signed)).wait();
  const after = await registry.records(key);
  assert.equal(after.status, 2n);
  assert.equal(after.docHash,record.docHash);
  assert.equal(after.issuedAt,record.issuedAt);
});

test("Explorer checks receipt inclusion, parent blocks, domain, signatures and historical state", async () => {
  const {ledger} = await import("../shared/ledger.js");
  const local = await deploy(chain.provider,issuer.address);
  const issue = await signIssue(local,issuer,original);
  await (await submitIssue(local.registry,issue)).wait();
  const revoke = await signRevoke(local,issuer,issue.record.certId);
  await (await submitRevoke(local.registry,revoke)).wait();
  const {rows,head} = await ledger(local);
  assert.deepEqual(rows.map(r=>r.action),["RegistryCreated","Issued","Revoked"]);
  assert.equal(rows[0].blockHash,rows[1].parentHash);
  assert.equal(rows[1].blockHash,rows[2].parentHash);
  assert.equal(rows[1].signer,issuer.address);
  assert.equal(rows[2].signer,issuer.address);
  assert.equal(rows[2].revokedAt,Number(revoke.record.revokedAt));
  assert.notEqual(rows[1].digest,rows[2].digest);
  assert.equal(rows[1].statusAtBlockEnd,"Active");
  assert.equal(rows[2].statusAtBlockEnd,"Revoked");
  assert.equal(rows[2].docHash,docHash(original));
  assert.equal(rows[2].number,head);
  assert.ok(rows.every(row=>BigInt(row.gasUsed)>0n));
  assert.doesNotThrow(()=>JSON.stringify(rows));
  await assert.rejects(ledger({...local,expectedIssuer:ZeroAddress}),/Issuer changed/);
});

test("Verification is a read-only call and mines no block", async () => {
  const {record} = await register();
  const block = await chain.provider.getBlockNumber();
  await verifyCertificate(registry,record.certId,original);
  assert.equal(await chain.provider.getBlockNumber(),block);
});

test("A duplicate PDF stops before signing or sending, including after revocation", async () => {
  const { record } = await register();
  const signer = { signTypedData() { assert.fail("Duplicate reached signer"); } };
  for (const revoked of [false, true]) {
    if (revoked) {
      const revocation = await signRevoke(ctx, issuer, record.certId);
      await (await submitRevoke(registry, revocation)).wait();
    }
    const height = await ctx.provider.getBlockNumber();
    await assert.rejects(signIssue(ctx, signer, Buffer.from(original)),
      error => error.existingId === record.certId);
    assert.equal(await registry.certificateIdByHash(docHash(original)), record.certId);
    assert.equal(await ctx.provider.getBlockNumber(), height);
  }
});

test("Two concurrent requests cannot register the same hash twice, even after revocation", async () => {
  const [first, second] = await Promise.all([signIssue(ctx, issuer, original), signIssue(ctx, issuer, original)]);
  assert.notEqual(first.record.certId, second.record.certId);
  await (await submitIssue(registry, first)).wait();
  await expectError(registry, attempt(registry, second), "DuplicateDocument");
  const revoke = await signRevoke(ctx, issuer, first.record.certId);
  await (await submitRevoke(registry, revoke)).wait();
  await expectError(registry, attempt(registry, second), "DuplicateDocument");
  assert.equal((await readRecord(registry, second.record.certId)).status, 0n);
  assert.equal(await registry.certificateIdByHash(first.record.docHash), first.record.certId);
});

test("An unavailable hash lookup blocks issuance before any ID or signature is requested", async () => {
  const unavailable = { registry: { async certificateIdByHash() { throw new Error("Lookup unavailable"); } } };
  await assert.rejects(signIssue(unavailable, issuer, original), /Lookup unavailable/);
});
