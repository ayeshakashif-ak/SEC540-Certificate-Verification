import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { Wallet, verifyTypedData } from "ethers";
import { docHash, checkId, issueRecord, issueTypes, revokeTypes, signingDomain } from "../shared/certificate.js";

const bytes = readFileSync("fixtures/original.pdf");
const changed = readFileSync("fixtures/modified.pdf");

test("Hash the exact PDF bytes, including trailing whitespace", () => {
  for (const pdf of [bytes, changed]) {
    assert.equal(docHash(pdf), "0x" + createHash("sha256").update(pdf).digest("hex"));
  }
  assert.notEqual(docHash(bytes), docHash(changed));
  assert.notEqual(docHash(bytes), docHash(Buffer.concat([bytes, Buffer.from("\n")])));
  assert.throws(() => docHash(Buffer.from("invalid")), /PDF/);
});

test("Random IDs are independent of the file and syntactically checked", () => {
  const a = issueRecord(bytes, 1);
  assert.equal(checkId(a.certId), a.certId);
  assert.notEqual(a.certId, issueRecord(bytes, 1).certId);
  assert.throws(() => checkId("CERT-0001"), /ID/);
});

test("Typed signature recovers issuer only for the signed operation and timestamp", async () => {
  const issuer = Wallet.createRandom();
  const domain = signingDomain(31337, Wallet.createRandom().address);
  const record = issueRecord(bytes, Math.floor(Date.now() / 1000));
  const sig = await issuer.signTypedData(domain, issueTypes, record);
  assert.equal(verifyTypedData(domain, issueTypes, record, sig), issuer.address);
  assert.notEqual(verifyTypedData(domain, revokeTypes, { certId: record.certId, revokedAt: record.issuedAt }, sig), issuer.address);
  assert.notEqual(verifyTypedData(domain, issueTypes, { ...record, issuedAt: record.issuedAt - 1n }, sig), issuer.address);
});

test("Synthetic PDFs differ in exactly one byte, grade A versus B", () => {
  assert.equal(bytes.length, changed.length);
  const offsets = [];
  for (let i = 0; i < bytes.length; i++) if (bytes[i] !== changed[i]) offsets.push(i);
  assert.equal(offsets.length, 1);
  assert.equal(String.fromCharCode(bytes[offsets[0]], changed[offsets[0]]), "AB");
});
