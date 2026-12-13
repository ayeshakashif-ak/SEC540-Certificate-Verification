import { explorer } from "./explorer.js";
import { BrowserProvider, JsonRpcProvider, Wallet, getAddress } from "ethers";
import artifact from "./build/CertRegistry.json";
import {
  chainId, rpcUrl, deployRegistry, loadRegistry, signIssue, submitIssue,
  signRevoke, submitRevoke, verifyCertificate, checkId,
} from "./shared/certificate.js";

const el = selector => document.querySelector(selector);
const provider = new JsonRpcProvider(rpcUrl, undefined, { cacheTimeout: -1 });
let refreshHistory, ctx, issuer, sessionWallet, issuedId;
const problem = error => error.shortMessage || error.message;
const bytes = async data => new Uint8Array(await data.get("pdf").arrayBuffer());

async function activate(address, publicIssuer) {
  issuer = getAddress(publicIssuer);
  ctx = await loadRegistry(provider, artifact.abi, address, issuer);
  el("#address").textContent = address;
  el("#issuer").textContent = issuer;
  el("#relayer").textContent = (await provider.send("eth_accounts", []))[0];
  const readOnly = new URLSearchParams(location.search).get("view") === "verify" || (!sessionWallet && !window.ethereum);
  if (readOnly) {
    el(".grid").classList.add("employer");
    el("#issue").closest("section").hidden = true;
    el("#revoke").closest("section").hidden = true;
    el("h1").textContent = "Employer verification";
    el("#details").open = true;
  }
  refreshHistory = explorer(ctx);
  el("#details").hidden = false;
  el("#setup").hidden = true;
  el("#network").textContent = "Local Ethereum · " + chainId + " · " + address.slice(0, 8) + "…";
  for (const button of document.querySelectorAll("form button")) button.disabled = false;
}

async function init() {
  if (BigInt(await provider.send("eth_chainId", [])) !== chainId) throw new Error("Expected chain 31337.");
  el("#network").textContent = "Local Ethereum · " + chainId;
  const query = new URLSearchParams(location.search);
  if (query.has("registry") || query.has("issuer")) {
    await activate(query.get("registry"), query.get("issuer"));
  } else {
    el("#start").disabled = false;
  }
}
init().catch(error => {
  el("#network").textContent = "Registry unavailable";
  el("#error").textContent = problem(error) + " Check the local lab and the registry link.";
});

el("#start").onclick = async () => {
  el("#start").disabled = true;
  el("#error").textContent = "";
  try {
    sessionWallet = Wallet.createRandom();
    const { domain } = await deployRegistry(provider, artifact, sessionWallet.address);
    await activate(domain.verifyingContract, sessionWallet.address);
    history.replaceState(null, "", "?registry=" + domain.verifyingContract + "&issuer=" + issuer);
  } catch (error) {
    el("#error").textContent = problem(error);
    el("#start").disabled = false;
  }
};

async function university() {
  if (sessionWallet) return sessionWallet;
  if (!window.ethereum) throw new Error("This tab is for verification. Use the original issuer tab or open the base URL for a new demo.");
  const wallet = new BrowserProvider(window.ethereum);
  if ((await wallet.getNetwork()).chainId !== chainId) throw new Error("Select local chain 31337 in your wallet.");
  const signer = await wallet.getSigner();
  if (await signer.getAddress() !== issuer) throw new Error("Select the authorized issuer account or return to the original demo tab.");
  return signer;
}

// Only the signed message is relayed. The disposable demo key never leaves this tab.
async function relay(submit, signed) {
  const relayer = await provider.getSigner(0);
  const tx = await submit(ctx.registry.connect(relayer), signed);
  const receipt = await tx.wait();
  void refreshHistory();
  return "Block #" + receipt.blockNumber + " · Transaction " + receipt.hash + "\nGas used " + receipt.gasUsed;
}

function bind(id, action) {
  const form = el("#" + id);
  const output = form.querySelector("output");
  const button = form.querySelector("button");
  form.oninput = () => { output.textContent = ""; };
  form.onsubmit = async event => {
    event.preventDefault();
    button.disabled = true;
    output.dataset.state = "";
    output.textContent = "Working…";
    try {
      const result = await action(new FormData(form));
      output.dataset.state = result.state || "";
      output.textContent = result.text;
    } catch (error) {
      output.dataset.state = "error";
      output.textContent = problem(error);
    } finally {
      button.disabled = false;
    }
  };
}

bind("issue", async data => {
  el("#copyId").hidden = true;
  const signed = await signIssue(ctx, await university(), await bytes(data));
  const receipt = await relay(submitIssue, signed);
  issuedId = signed.record.certId;
  for (const form of ["verify", "revoke"]) {
    el("#" + form + " input[name=id]").value = issuedId;
    el("#" + form + " output").textContent = "";
  }
  el("#copyId").hidden = false;
  el("#copyId").textContent = "Copy issued ID";
  return { text: "Issued\n" + issuedId + "\nSHA-256 " + signed.record.docHash +
    "\nIssued at " + new Date(Number(signed.record.issuedAt) * 1000).toISOString() + "\n" + receipt };
});

bind("verify", async data => {
  const current = await loadRegistry(provider, artifact.abi, ctx.domain.verifyingContract, issuer);
  const { status, hash } = await verifyCertificate(current.registry, data.get("id").trim(), await bytes(data));
  void refreshHistory();
  return { state: status, text: status + "\nSHA-256 " + hash };
});

bind("revoke", async data => {
  const id = checkId(data.get("id").trim());
  if (!confirm("Permanently revoke this certificate?\n" + id)) return { text: "Cancelled" };
  const signed = await signRevoke(ctx, await university(), id);
  const receipt = await relay(submitRevoke, signed);
  el("#verify output").textContent = "";
  return { state: "Revoked", text: "Revoked\n" + id + "\nSigned at " + new Date(Number(signed.record.revokedAt)*1000).toISOString() + "\n" + receipt };
});

for (const [selector, getText] of [["#copyLink", () => { const link = new URL(location.href); link.searchParams.set("view", "verify"); return link.href; }], ["#copyId", () => issuedId]]) {
  el(selector).onclick = async event => {
    const button = event.currentTarget;
    try {
      await navigator.clipboard.writeText(getText());
      button.textContent = "Copied";
    } catch {
      button.textContent = "Select and copy the text manually";
    }
  };
}
