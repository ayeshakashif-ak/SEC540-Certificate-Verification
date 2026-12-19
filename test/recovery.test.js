import { test } from "node:test";
import assert from "node:assert/strict";
import { Wallet, ZeroHash } from "ethers";
import { protect, recover } from "../shared/keys.js";
import { inspectDeployment, trustedRegistry } from "../shared/trust.js";
import { simulation, deploy, artifact } from "../scripts/local.js";

test("An otherwise consistent registry link needs independent operator approval", async t => {
  const chain = await simulation();
  t.after(() => chain.close());
  const issuer = Wallet.createRandom().address;
  const ctx = await deploy(chain.provider, issuer);
  const other = await deploy(chain.provider, Wallet.createRandom().address);
  const record = await inspectDeployment(chain.provider, artifact(), ctx.domain.verifyingContract, issuer);
  const publicKey = await ctx.relayer.getAddress();
  const unsafe = await deploy(chain.provider, publicKey);
  await assert.rejects(inspectDeployment(chain.provider, artifact(), unsafe.domain.verifyingContract, publicKey),
    /independent university key/);
  const check = (directory, target = ctx) => trustedRegistry(chain.provider, artifact().abi,
    target.domain.verifyingContract, target.expectedIssuer, directory);
  await assert.rejects(check([]), /Unapproved/);
  await assert.rejects(check([record], other), /Unapproved/);
  await assert.rejects(check([{...record, issuer: other.expectedIssuer}]), /Unapproved/);
  await assert.rejects(check([{...record, codeHash: ZeroHash}]), /differs/);
  await assert.rejects(check([{...record, deploymentHash: ZeroHash}]), /differs/);
  await assert.rejects(inspectDeployment(chain.provider, {...artifact(), bytecode: "0x00"},
    record.registry, issuer), /Unexpected registry/);
  assert.equal((await check([record])).expectedIssuer, issuer);
});

test("Encrypted backup restores only the correct issuer with the correct password", async () => {
  const wallet = Wallet.createRandom(), password = Wallet.createRandom().address;
  await assert.rejects(protect(wallet, "", ""), /12 characters/);
  await assert.rejects(protect(wallet, password, ""), /match/);
  const json = await protect(wallet, password, password);
  assert.ok(!json.includes(wallet.privateKey.slice(2)));
  assert.ok(!json.includes(wallet.mnemonic.phrase));
  assert.equal((await recover(json, password, wallet.address)).address, wallet.address);
  await assert.rejects(recover(json, password + "x", wallet.address), /Incorrect/);
  await assert.rejects(recover(json, password, Wallet.createRandom().address), /different issuer/);
});
