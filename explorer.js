import { ledger } from "./shared/ledger.js";

const get = id => document.getElementById(id);
const short = hex => hex.slice(0,10) + "…" + hex.slice(-6);
const utc = time => new Date(1000*time).toISOString().replace("T"," ").replace(".000Z"," UTC");
const node = (tag,text) => {
  const n = document.createElement(tag);
  n.textContent = text;
  return n;
};

function entry(row) {
  const item = document.createElement("details");
  const title = document.createElement("summary");
  const operation = row.action === "RegistryCreated" ? "Deployed" : row.action;
  const badge = node("strong",operation);
  badge.dataset.action = operation;
  title.append(node("b","#"+row.number),badge,node("code",short(row.transaction)),
    node("span",Number(row.gasUsed).toLocaleString("en-US")+" gas"),node("small",utc(row.time)));
  const dl = document.createElement("dl");
  const field = (name,val) => dl.append(node("dt",name),node("dd",val));
  field("Block hash",row.blockHash);
  field("Parent hash",row.parentHash);
  field("Transaction",row.transaction);
  field("Gas payer",row.relayer);
  if (row.certId) {
    field("Certificate ID",row.certId);
    field("Storage key",row.storageKey);
    field("SHA-256",row.docHash);
    field("State at block end",row.statusAtBlockEnd);
    field("Issued",utc(row.issuedAt));
    if (row.revokedAt) field("Revoked",utc(row.revokedAt));
    field("Signed type",row.type);
    field("EIP-712 digest",row.digest);
    field("Recovered issuer",row.signer);
    field("Signature",row.signature);
  }
  item.append(title,dl);
  return item;
}

export function explorer(ctx) {
  let snapshot, revision = 0;
  function show() {
    const query = get("filter").value.trim().toLowerCase();
    const matches = snapshot.rows.filter(r => [r.transaction, r.certId, r.blockHash, r.action, "#"+r.number]
      .some(value => value?.toLowerCase().includes(query)));
    get("events").replaceChildren(...matches.reverse().map(entry));
    if (!matches.length) get("events").append(node("p","No matching registry transactions."));
  }
  async function refresh() {
    const current = ++revision;
    get("export").disabled = true;
    get("chainStatus").textContent = "Checking receipts and parent blocks…";
    try {
      const data = await ledger(ctx);
      if (current !== revision) return;
      snapshot = data;
      get("chainStatus").textContent = "Chain " + data.chainId + " · Latest block #" + data.head +
        " · " + data.rows.length + " registry transaction" + (data.rows.length === 1 ? "" : "s");
      show();
      get("export").disabled = false;
    } catch (error) {
      if (current !== revision) return;
      snapshot = null;
      get("events").replaceChildren();
      get("chainStatus").textContent = "History unavailable. " + (error.shortMessage ?? error.message);
    }
  }
  get("refresh").onclick = refresh;
  get("filter").oninput = () => { if (snapshot) show(); };
  get("export").onclick = () => {
    if (!snapshot) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(snapshot,null,2)],{type:"application/json"}));
    const link = document.createElement("a");
    link.download = "SEC540-registry-" + snapshot.registry + "-block-" + snapshot.head + ".json";
    link.href = url;
    link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  get("explorer").hidden = false;
  void refresh();
  return refresh;
}
