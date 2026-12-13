import { readFileSync } from "node:fs";
import { BrowserProvider } from "ethers";
import { deployRegistry } from "../shared/certificate.js";

export function artifact() {
  return JSON.parse(readFileSync("build/CertRegistry.json", "utf8"));
}

export function deploy(provider, issuerAddress) {
  return deployRegistry(provider, artifact(), issuerAddress);
}

// Each call creates an independent, disposable EVM. No listening RPC port.
export async function simulation(name = "hardhatMainnet") {
  const { network } = await import("hardhat");
  const connection = await network.create(name);
  const provider = new BrowserProvider(connection.provider, undefined, { cacheTimeout: -1 });
  return { provider, async close() { provider.destroy(); await connection.close(); } };
}
