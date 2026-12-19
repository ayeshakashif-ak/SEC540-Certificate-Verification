import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { initState, save, stateDir } from "./state.js";
import { inspectDeployment, trustedRegistry } from "../shared/trust.js";
import { artifact } from "./local.js";
const path = join(stateDir, "trusted-registries.json");
export function directory() {
  if (!existsSync(path)) return [];
  const entries = JSON.parse(readFileSync(path, "utf8"));
  if (!Array.isArray(entries)) throw new Error("Invalid registry directory.");
  return entries;
}
export async function approve(provider, registry, issuer) {
  initState();
  const entry = await inspectDeployment(provider, artifact(), registry, issuer);
  const current = directory();
  const old = current.find(item => item.registry === entry.registry);
  if (old && old.deploymentHash !== entry.deploymentHash) throw new Error("Conflicting deployment. Check the lab backup.");
  save(path, [entry, ...current.filter(item => item.registry !== entry.registry)]);
}
export function openRegistry(provider, registry, issuer) {
  return trustedRegistry(provider, artifact().abi, registry, issuer, directory());
}
