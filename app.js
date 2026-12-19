import { explorer } from "./explorer.js";
import { BrowserProvider, JsonRpcProvider, Wallet, getAddress } from "ethers";
import artifact from "./build/CertRegistry.json";
import {
  chainId, rpcUrl, deployRegistry, signIssue, submitIssue, docHash,
  signRevoke, submitRevoke, verifyHash, checkId,
} from "./shared/certificate.js";
import { trustedRegistry } from "./shared/trust.js";
import { protect, recover } from "./shared/keys.js";

const el = selector => document.querySelector(selector);
const provider = new JsonRpcProvider(rpcUrl, undefined, { cacheTimeout: -1 });
let refreshHistory, ctx, issuer, sessionWallet, issuedId, address;
const problem = error => error.shortMessage || error.message;
const bytes = async data => new Uint8Array(await data.get("pdf").arrayBuffer());
const query = new URLSearchParams(location.search);
const readOnly = query.get("view") === "verify";
const keyName = () => "sec540-v3-" + issuer;
const link = (registry, signer) => "?registry=" + registry + "&issuer=" + signer;
async function directory() {
  const response = await fetch("/trusted-registries.json", { cache: "no-store", signal: AbortSignal.timeout(4500) });
  if (!response.ok) throw new Error("University directory unavailable.");
  const entries = await response.json();
  if (!Array.isArray(entries)) throw new Error("Invalid university directory.");
  return entries;
}
async function authorized() {
  return trustedRegistry(provider, artifact.abi, address, issuer, await directory());
}

function signingControls() {
  const cached = !!localStorage.getItem(keyName());
  el("#keys").hidden = false;
  el("#download").hidden = !cached;
  el("#lock").hidden = !sessionWallet;
  el("#external").hidden = !!sessionWallet || !window.ethereum;
  el("#unlock").hidden = !!sessionWallet;
  el("#keyStatus").textContent = sessionWallet ?
    "Signing unlocked for " + issuer + (cached ? ". Keep an encrypted backup and the passphrase separately." : ".") :
    (cached ? "Unlock the encrypted key saved in this browser." : "Select the encrypted university backup to restore access.");
  for (const id of ["issue","revoke"]) el("#"+id+" button").disabled = !sessionWallet;
}

async function activate() {
  ctx = await authorized();
  el("#address").textContent = address;
  el("#issuer").textContent = issuer;
  el("#relayer").textContent = (await provider.send("eth_accounts", []))[0];
  if (readOnly) {
    el(".grid").classList.add("employer");
    el("#issue").closest("section").hidden = true;
    el("#revoke").closest("section").hidden = true;
    el("h1").textContent = "Employer verification";
    el("#details").open = true;
  } else signingControls();
  refreshHistory = explorer(ctx);
  el("#refresh").onclick = () => { void recheck(true); void refreshHistory(); };
  el("#details").hidden = el(".grid").hidden = false;
  el("#approval").hidden = el("#setup").hidden = true;
  el("#network").textContent = "Local Ethereum · " + chainId + " · " + address.slice(0, 8) + "…";
  el("#verify button").disabled = false;
  el("#error").textContent = "";
}

function pending() {
  el("#setup").hidden = true;
  el("#approval").hidden = false;
  el("#command").textContent = "npm run trust -- " + address + " " + issuer;
  signingControls();
}

async function init() {
  if (BigInt(await provider.send("eth_chainId", [])) !== chainId) throw new Error("Expected chain 31337.");
  el("#network").textContent = "Local Ethereum · " + chainId;
  if (query.has("registry") || query.has("issuer") || readOnly) {
    address = getAddress(query.get("registry"));
    issuer = getAddress(query.get("issuer"));
    if (!readOnly && localStorage.getItem("sec540-pending") === link(address, issuer)) {
      pending();
      return;
    }
    await activate();
  } else {
    for (const item of await directory()) {
      const a = document.createElement("a");
      a.href = link(getAddress(item.registry), getAddress(item.issuer));
      a.textContent = "Resume registry " + item.registry;
      el("#resume").append(a);
    }
    el("#setup").hidden = el("#start").disabled = false;
  }
}
init().catch(error => {
  el("#network").textContent = "Registry unavailable";
  el("#error").textContent = problem(error) + " Check the local lab and the registry link.";
});

el("#create").onsubmit = async event => {
  event.preventDefault();
  el("#start").disabled = true;
  el("#error").textContent = "";
  el("#start").textContent = "Encrypting and deploying…";
  try {
    const wallet = Wallet.createRandom();
    const encrypted = await protect(wallet, el("#password").value, el("#repeat").value);
    issuer = wallet.address;
    localStorage.setItem(keyName(), encrypted);
    const { domain } = await deployRegistry(provider, artifact, issuer);
    address = domain.verifyingContract;
    sessionWallet = wallet;
    localStorage.setItem("sec540-pending", link(address, issuer));
    history.replaceState(null, "", link(address, issuer));
    pending();
  } catch (error) {
    el("#error").textContent = problem(error);
  } finally {
    el("#create").reset();
    el("#start").textContent = "Deploy demo registry";
    el("#start").disabled = false;
  }
};
el("#approved").onclick = async () => {
  el("#approved").disabled = true;
  try {
    await activate();
    localStorage.removeItem("sec540-pending");
  } catch (error) { el("#error").textContent = problem(error); }
  finally { el("#approved").disabled = false; }
};

el("#download").onclick = () => {
  const backup = localStorage.getItem(keyName());
  if (!backup) return signingControls();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([backup], { type: "application/json" }));
  a.download = "SEC540-issuer-" + issuer + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
el("#lock").onclick = () => { sessionWallet = undefined; signingControls(); };
el("#unlock").onsubmit = async event => {
  event.preventDefault();
  el("#unlock button").disabled = true;
  try {
    const file = el("#backup").files[0];
    if (file?.size > 16384) throw new Error("Backup too large.");
    const json = file ? await file.text() : localStorage.getItem(keyName());
    if (!json) throw new Error("Select the university backup.");
    const wallet = await recover(json, el("#secret").value, issuer);
    localStorage.setItem(keyName(), json);
    sessionWallet = wallet;
    signingControls();
    el("#error").textContent = "";
  } catch (error) { el("#error").textContent = problem(error); }
  finally { el("#unlock").reset(); el("#unlock button").disabled = false; }
};
el("#external").onclick = async () => {
  try {
    const wallet = new BrowserProvider(window.ethereum);
    if ((await wallet.getNetwork()).chainId !== chainId) throw new Error("Select local chain 31337.");
    const signer = await wallet.getSigner();
    if (await signer.getAddress() !== issuer) throw new Error("Select the authorized issuer account.");
    sessionWallet = signer;
    signingControls();
    el("#error").textContent = "";
  } catch (error) { el("#error").textContent = problem(error); }
};

async function university() {
  await authorized();
  if (readOnly || !sessionWallet) throw new Error("Unlock signing first.");
  return sessionWallet;
}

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
      button.disabled = !sessionWallet;
    }
  };
}

bind("issue", async data => {
  el("#copyId").hidden = true;
  const signed = await signIssue(ctx, await university(), await bytes(data));
  const receipt = await relay(submitIssue, signed);
  issuedId = signed.record.certId;
  invalidate();
  for (const form of ["verify", "revoke"]) {
    el("#" + form + " input[name=id]").value = issuedId;
    el("#" + form + " output").textContent = "";
  }
  el("#copyId").hidden = false;
  el("#copyId").textContent = "Copy issued ID";
  return { text: "Issued\n" + issuedId + "\nSHA-256 " + signed.record.docHash +
    "\nIssued at " + new Date(Number(signed.record.issuedAt) * 1000).toISOString() + "\n" + receipt };
});

// Keep only a candidate digest and ID for rechecks. Each edit invalidates
// pending work so a late RPC response cannot label a different PDF.
const verifyForm = el("#verify");
const verdict = verifyForm.querySelector("output");
let candidate, revision = 0;
function invalidate() {
  revision++;
  candidate = undefined;
  verdict.dataset.state = verdict.textContent = "";
}
function display(state, text) {
  verdict.dataset.state = state;
  verdict.textContent = text;
}
verifyForm.oninput = invalidate;
verifyForm.onsubmit = async event => {
  event.preventDefault();
  invalidate();
  const current = revision;
  try {
    display("", "Checking…");
    const data = new FormData(verifyForm);
    const id = checkId(data.get("id").trim());
    const hash = docHash(await bytes(data));
    if (current !== revision) return;
    candidate = { id, hash };
    await recheck(true);
  } catch (error) {
    if (current === revision) display("error", problem(error));
  }
};

async function recheck(force = false) {
  const item = candidate;
  if (!item || (item.busy && !force)) return;
  const current = ++revision;
  item.busy = true;
  if (force) display("", "Checking…");
  const timer = setTimeout(() => {
    if (current === revision) {
      revision++;
      item.busy = false;
      display("error", "Verification timed out. Awaiting a fresh check.");
    }
  }, 6500);
  try {
    const trusted = await authorized();
    const result = await verifyHash(trusted.registry, item.id, item.hash);
    if (current !== revision) return;
    const changed = item.blockHash !== result.blockHash;
    item.blockHash = result.blockHash;
    if (changed || force || verdict.dataset.state !== result.status) {
      display(result.status, result.status + "\nChecked at block #" + result.blockNumber + "\nSHA-256 " + result.hash);
      if (changed) void refreshHistory();
    }
  } catch (error) {
    if (current === revision) display("error", "Verification unavailable. " + problem(error));
  } finally {
    clearTimeout(timer);
    if (current === revision) item.busy = false;
  }
}
setInterval(() => { if (!document.hidden) void recheck(); }, 2500);
document.addEventListener("visibilitychange", () => {
  if (document.hidden && candidate) {
    revision++;
    candidate.busy = false;
    display("", "Paused. Rechecking on return…");
  } else void recheck(true);
});
window.addEventListener("pageshow", () => void recheck(true));
window.addEventListener("focus", () => void recheck(true));

bind("revoke", async data => {
  const id = checkId(data.get("id").trim());
  if (!confirm("Permanently revoke this certificate?\n" + id)) return { text: "Cancelled" };
  const signed = await signRevoke(ctx, await university(), id);
  const receipt = await relay(submitRevoke, signed);
  void recheck(true);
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
