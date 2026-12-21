import { checkId, docHash, verifyHash } from "./shared/certificate.js";
import { el, problem, bytes, authorized, selectRegistry, unavailable, showRegistry } from "./shared/portal.js";

let selected, refreshHistory;
async function init() {
  selected = await selectRegistry("Verify with registry");
  if (!selected) return;
  const ctx = await authorized(selected.address, selected.issuer);
  refreshHistory = await showRegistry(ctx);
  el("#details").open = true;
  el("#refresh").onclick = () => { void recheck(true); void refreshHistory(); };
  el("#verify button").disabled = false;
}
init().catch(unavailable);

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
    const trusted = await authorized(selected.address, selected.issuer);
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
