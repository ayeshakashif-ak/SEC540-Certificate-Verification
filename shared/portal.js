import { getAddress, JsonRpcProvider } from "ethers";
import artifact from "../build/CertRegistry.json";
import { chainId, rpcUrl } from "./certificate.js";
import { trustedRegistry } from "./trust.js";
import { explorer } from "../explorer.js";

export const el = selector => document.querySelector(selector);
export const provider = new JsonRpcProvider(rpcUrl, undefined, { cacheTimeout: -1 });
export const problem = error => error.shortMessage || error.message;
export const bytes = async data => new Uint8Array(await data.get("pdf").arrayBuffer());
export const link = (registry, signer) => "?registry=" + registry + "&issuer=" + signer;
async function directory() {
  const response = await fetch("/trusted-registries.json", { cache: "no-store", signal: AbortSignal.timeout(4500) });
  if (!response.ok) throw new Error("University directory unavailable.");
  const entries = await response.json();
  if (!Array.isArray(entries)) throw new Error("Invalid university directory.");
  return entries;
}
export async function authorized(address, issuer) {
  return trustedRegistry(provider, artifact.abi, address, issuer, await directory());
}

export async function selectRegistry(label) {
  if (BigInt(await provider.send("eth_chainId", [])) !== chainId) throw new Error("Expected chain 31337.");
  el("#network").textContent = "Local Ethereum · " + chainId;
  const query = new URLSearchParams(location.search);
  if (query.has("registry") || query.has("issuer")) {
    return { address: getAddress(query.get("registry")), issuer: getAddress(query.get("issuer")) };
  }
  const entries = await directory();
  for (const item of entries) {
    const a = document.createElement("a");
    a.href = link(getAddress(item.registry), getAddress(item.issuer));
    a.textContent = label + " " + item.registry;
    el("#resume").append(a);
  }
  if (!entries.length) el("#resume").textContent = "No approved registries yet.";
  el("#setup").hidden = false;
}

export function unavailable(error) {
  el("#network").textContent = "Registry unavailable";
  el("#error").textContent = problem(error) + " Check the local lab and the registry link.";
}

export async function showRegistry(ctx) {
  const address = ctx.domain.verifyingContract;
  el("#address").textContent = address;
  el("#issuer").textContent = ctx.expectedIssuer;
  el("#relayer").textContent = (await provider.send("eth_accounts", []))[0];
  el("#network").textContent = "Local Ethereum · " + chainId + " · " + address.slice(0, 8) + "…";
  el("#details").hidden = el(".grid").hidden = false;
  el("#setup").hidden = true;
  el("#error").textContent = "";
  return explorer(ctx);
}
