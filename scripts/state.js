import { homedir } from "node:os";
import { join, resolve, relative, isAbsolute, sep } from "node:path";
import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { id } from "ethers";

// Separate checkouts get separate lab state. Keep private files out of Vite's web root.
export const stateDir = resolve(process.env.SEC540_HOME ||
  join(homedir(), ".sec540", id(process.cwd()).slice(2, 14)));
const pathFromProject = relative(process.cwd(), stateDir);
if (!isAbsolute(pathFromProject) && pathFromProject !== ".." && !pathFromProject.startsWith(".." + sep)) {
  throw new Error("Choose a SEC540_HOME outside the project.");
}
export function save(path, data) {
  const temp = path + ".tmp";
  writeFileSync(temp, JSON.stringify(data, null, 2) + "\n", { mode: 0o600, flush: true });
  renameSync(temp, path);
}
export function initState() {
  mkdirSync(stateDir, { recursive: true, mode: 0o700 });
}
