import { BrowserProvider, Wallet } from "ethers";
import artifact from "./build/CertRegistry.json";
import {
  chainId, deployRegistry, signIssue, submitIssue, signRevoke, submitRevoke, checkId, DuplicateDocument,
} from "./shared/certificate.js";
import { el, provider, problem, bytes, link, authorized, selectRegistry, unavailable, showRegistry } from "./shared/portal.js";
import { protect, recover } from "./shared/keys.js";

const verifier = "http://127.0.0.1:5174/";
let refreshHistory, ctx, issuer, sessionWallet, issuedId, address;
const keyName = () => "sec540-v3-" + issuer;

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
  ctx = await authorized(address, issuer);
  refreshHistory = await showRegistry(ctx);
  el("#refresh").onclick = refreshHistory;
  el("#openVerifier").href = verifier + link(address, issuer);
  el("#handoff").hidden = false;
  el("#approval").hidden = true;
  signingControls();
}

function pending() {
  el("#setup").hidden = true;
  el("#approval").hidden = false;
  el("#command").textContent = "npm run trust -- " + address + " " + issuer;
  signingControls();
}

async function init() {
  // Keep previously shared verifier links read-only.
  if (new URLSearchParams(location.search).get("view") === "verify") {
    location.replace(verifier + location.search);
    return;
  }
  const selected = await selectRegistry("Resume registry");
  if (!selected) {
    el("#start").disabled = false;
    return;
  }
  ({ address, issuer } = selected);
  if (localStorage.getItem("sec540-pending") === link(address, issuer)) return pending();
  await activate();
}
init().catch(unavailable);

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
  await authorized(address, issuer);
  if (!sessionWallet) throw new Error("Unlock signing first.");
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
  form.oninput = () => {
    output.textContent = "";
    if (id === "issue") el("#copyId").hidden = true;
  };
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
  let signed;
  try {
    signed = await signIssue(ctx, await university(), await bytes(data));
  } catch (error) {
    if (!(error instanceof DuplicateDocument)) throw error;
    issuedId = error.existingId;
    el("#copyId").textContent = "Copy existing ID";
    el("#copyId").hidden = false;
    return { state: "Duplicate", text: error.message };
  }
  const receipt = await relay(submitIssue, signed);
  issuedId = signed.record.certId;
  el("#revoke input[name=id]").value = issuedId;
  el("#revoke output").textContent = "";
  el("#copyId").hidden = false;
  el("#copyId").textContent = "Copy issued ID";
  return { text: "Issued\n" + issuedId + "\nSHA-256 " + signed.record.docHash +
    "\nIssued at " + new Date(Number(signed.record.issuedAt) * 1000).toISOString() + "\n" + receipt };
});

bind("revoke", async data => {
  const id = checkId(data.get("id").trim());
  if (!confirm("Permanently revoke this certificate?\n" + id)) return { text: "Cancelled" };
  const signed = await signRevoke(ctx, await university(), id);
  const receipt = await relay(submitRevoke, signed);
  return { state: "Revoked", text: "Revoked\n" + id + "\nSigned at " + new Date(Number(signed.record.revokedAt)*1000).toISOString() + "\n" + receipt };
});

for (const [selector, getText] of [["#copyLink", () => el("#openVerifier").href], ["#copyId", () => issuedId]]) {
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
