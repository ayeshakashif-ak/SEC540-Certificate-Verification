import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import solc from "solc";

const sourceName = "CertRegistry.sol";
const input = {
  language: "Solidity",
  sources: { [sourceName]: { content: readFileSync("contracts/" + sourceName, "utf8") } },
  settings: {
    optimizer: { enabled: true, runs: 200 },
    evmVersion: "cancun",
    outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } },
  },
};

const output = JSON.parse(solc.compile(JSON.stringify(input), {
  import(name) {
    if (!name.startsWith("@openzeppelin/contracts/")) return { error: "Unsupported import" };
    return { contents: readFileSync("node_modules/" + name, "utf8") };
  },
}));

for (const diagnostic of output.errors ?? []) console.error(diagnostic.formattedMessage);
if (output.errors?.some(({ severity }) => severity === "error")) process.exit(1);
const contract = output.contracts[sourceName].CertRegistry;
mkdirSync("build", { recursive: true });
const file = "build/CertRegistry.json";
const compiled = JSON.stringify({
  abi: contract.abi,
  bytecode: "0x" + contract.evm.bytecode.object,
  compiler: solc.version(),
}, null, 2);
if (!existsSync(file) || readFileSync(file, "utf8") !== compiled) writeFileSync(file, compiled);
console.log("Compiled with " + solc.version());
