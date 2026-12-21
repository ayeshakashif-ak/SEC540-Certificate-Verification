# Blockchain-Based Certificate Verification and Revocation Using Digital Signatures

SEC 540 • Ayesha Kashif (528), Warisha Ali (529), Aiman Fatima Soofi (530)

A local Ethereum prototype for one university. A graduate shares the original PDF and a random certificate ID. The employer checks those exact bytes against the university's registry without a wallet. This implements the issuance, verification and revocation flow in TP2 sections 3, 6 and 7.

## Start here

Use Node.js 22.13+ within the 22.x line or Node.js 24.x, with npm. Node 22.17.0 and npm 11.8.0 are sufficient. Extract the ZIP and open PowerShell or a terminal in the folder containing package.json. Keep the folder on a local drive. Run these commands in order.

```powershell
node --version
npm --version
npm ci
npm ls --depth=0
npm test
npm run demo
npm run lab
```

The first install needs access to the npm registry. The test suite and console demo each create an isolated Hardhat blockchain and close it afterward. Their IDs work only during that run. The last command starts a separate interactive lab. It stays running until Ctrl+C. No account import, .env file, private key entry, real ETH or browser extension is required for the lab.

| Contract result | Meaning for this ID |
| --- | --- |
| Valid | An active, authorized record matches the supplied bytes. |
| Mismatch | The ID exists, but the PDF hash differs. This check runs before the revocation check. |
| Revoked | The PDF matches and the university revoked this ID. |
| NotFound | The registry has no record for this well-formed ID. |

A malformed ID, non-PDF input, missing deployment or unavailable node is an error. The app never converts a connection failure into a certificate result. Each result identifies the block queried. The visible tab rechecks the last ID and digest every 2.5 seconds, on return to the tab and on explorer refresh. A timeout or directory failure clears the verdict. Editing either input invalidates pending work. Results are snapshots and a screenshot can become outdated.

## University and employer in separate terminals

With the lab running, open another terminal in this directory. Run `npm run issuer`. The first run prompts for a new passphrase twice, deploys a separate registry and approves the locally created deployment. Later runs unlock that CLI issuer. Password prompts hide what you type. Copy its local verifier link into a browser on this machine to see a read-only view. Do not deploy another registry in that tab.

Enter these commands at the `issuer>` prompt, substituting the ID printed by the first command.

```text
issue fixtures/original.pdf
verify <id> fixtures/original.pdf
verify <id> fixtures/modified.pdf
history
revoke <id>
verify <id> fixtures/original.pdf
history
exit
```

The university can use any synthetic PDF path, including a quoted path with spaces. The interactive revoke command executes immediately. Exit locks the key. Rerun `npm run issuer` to reopen the same CLI account.

An employer in a third terminal can independently run the following commands while the lab is up. No private key or wallet is needed. Use the registry and issuer addresses approved by the local operator.

```powershell
npm run verify -- <registry> <issuer> <id> fixtures/original.pdf
npm run history -- <registry> <issuer>
```

## Commands and versions

| Command | Purpose |
| --- | --- |
| `npm ci` | Install the exact package-lock.json dependency tree, including native platform packages. |
| `npm run compile` | Compile Solidity to build/CertRegistry.json with the pinned local solc-js, Cancun target and 200 optimizer runs. |
| `npm test` | Recompile and run Node's test runner with real signatures and Hardhat EVM calls. |
| `npm run demo` | Recompile, deploy, issue, verify, revoke and verify again. Print actual signer recovery, transaction hashes and receipt gas. |
| `npm run lab` | Start the Hardhat RPC on loopback port 8545 and Vite on loopback port 5173 together. |
| `npm run issuer` | Create or unlock the encrypted CLI issuer on a running lab. |
| `npm run history -- <registry> <issuer>` | Fetch the selected registry’s public transactions as JSON. |
| `npm run build` | Compile and bundle the browser client into dist. Use the lab or Vite preview with the running RPC and local directory service. A standalone static bundle lacks the trusted directory. |
| `npm run chain` and `npm run dev` | Alternative manual startup. Use one terminal per command instead of running the combined lab. Both approaches use the same saved blocks. |
| `npm run trust -- <registry> <issuer>` | Operator only. Check the independently confirmed deployment and save a local approval. |
| `npm run deploy -- <public-issuer-address>` | Optional. Deploy and approve for an existing independent test wallet on a running node. Prints a local URL. |
| `npm run verify -- <registry> <issuer> <id> <pdf-path>` | Query the running node in another terminal after compilation. Use public addresses from Registry details. Quote paths with spaces. |

Replace every angle-bracket placeholder with its actual value, including the brackets. If PowerShell blocks npm.ps1, run the same commands with npm.cmd. If ports are occupied, close the earlier lab or local node first.

Hardhat provides the chain. The compiler script resolves OpenZeppelin from node_modules, which avoids a separate compiler download. Ethers connects directly to the Hardhat provider, so no ethers plugin or toolbox is necessary.

## Why these implementation choices matter

- **PDF integrity.** Both clients read raw bytes. The header check only catches accidental file selection. It does not validate the PDF structure or scan the file. Re-exporting a visually identical document can change its hash.
- **Random IDs.** The app draws 32 random bytes independently of personal data. The contract rejects zero and permanently reserves each issued ID. Different IDs may refer to identical files. Finalize the bytes before hashing. Adding the ID to the PDF afterward would change those bytes.
- **Signed time.** The issuer takes the latest local block's timestamp in Unix seconds. An idle chain can lag the wall clock. Solidity rejects zero and future times. This time is a signed claim, distinct from the block that records the transaction.
- **Separate instructions.** The signed types are `Certificate(bytes32 certId,bytes32 docHash,uint64 issuedAt)` and `Revocation(bytes32 certId,uint64 revokedAt)`. Each operation has its own type hash. A revocation time must be at least the recorded issue time and no later than the current block. The signed revocation time appears in the Revoked event.
- **Trusted signer.** The deployment constructor pins one nonzero issuer address. OpenZeppelin reconstructs the EIP-712 digest and recovers the ECDSA signer on secp256k1. Both writes require equality with the immutable issuer. Anyone can relay a signed instruction. An issuer transaction with an invalid signature fails too.
- **Domain and replay.** Domain name CertRegistry, version 3, current chain ID and registry address separate this format from the earlier demo and other deployments. Reusing an ID fails even after revocation. A second revocation fails. These irreversible state transitions prevent duplicate execution inside the same domain. There is no expiry for an unused signed instruction. Anyone holding one can submit it.
- **Status and privacy.** The mapping key is Keccak-256 of the 32 raw ID bytes. Each record stores the SHA-256 digest, signed issue time and state (Absent, Active or Revoked). The original ID is public in events and calldata. Hashing the ID does not conceal it. The signature remains visible in transaction calldata. Files, names, grades and keys stay off-chain. Hashes can still link identical documents. The university signature authenticates the record, while the truth of the academic claim depends on university procedures.

### Trust and recovery

- **Independent approval.** The operator controls a local directory outside the web root. `scripts/trust.js` checks the direct deployment transaction against the compiled constructor and issuer. It pins chain ID, both addresses, runtime code hash and deployment block hash. The employer page and Node clients use `shared/trust.js` to verify these pins and the on-chain issuer and EIP-712 domain. A link alone cannot enroll an issuer. Always open the trusted local application. A fake website can display anything.
- **Signing access.** The browser uses ethers V3 encrypted JSON with scrypt and stores the encrypted backup locally. Reloading locks the key. Unlock it in the same browser or select the saved JSON file and enter the passphrase in a fresh browser. The app checks the recovered address. Keep the browser backup and passphrase separately. The CLI keeps its own encrypted wallet and registry information in `issuer.json`. The CLI file and browser backup have different formats. Losing the passphrase or all backup copies loses signing access. Existing records stay readable. The issuer is immutable, so recovery without the key requires a new deployment and reissuance.
- **Chain recovery.** `scripts/chain.js` saves one signed transaction per auto-mined block with its time and hashes. At startup it replays those transactions on the local Hardhat EVM and checks the genesis, transaction and block hashes before serving requests. This reconstructs the same history. It creates no extra issuance or revocation on the restored chain. A failed validation stops startup. Keep the original lab folder and pinned versions. The local RPC supports the project's read calls and standard transactions from Hardhat account 0. Use isolated tests for special development RPC commands.
- **Backup.** The lab prints its state folder under your home directory in `.sec540`. Stop the lab before copying the entire state folder, including `chain.json`, `trusted-registries.json` and any `issuer.json`. Keep it outside the repository. Keep the browser backup separately. To move a lab, point **each** terminal at the same copied folder before starting, for example with `$env:SEC540_HOME = "$HOME\SEC540-restored"` in PowerShell. To start fresh, choose a new empty folder and a fresh university key. Use a single running node per state folder. Never silently replace newer records with an old snapshot.
- **Scope.** This is a trusted, single-machine teaching environment. The operator controls the directory and history. A local administrator could replace files or roll back the chain. Encrypted backups do not protect a compromised browser or an unlocked session. A production university would need independent identity governance, protected signing, rotation, durable replicated storage and independent chain validation. Never reuse a key after resetting to the same chain ID and contract address, which can recreate a signing domain.


## Architecture and evidence checks

| Component | Where it runs | Source and behavior |
| --- | --- | --- |
| University | Off-chain | `scripts/issuer.js` or `app.js` reads PDF bytes. `shared/certificate.js` computes SHA-256, generates IDs and signs typed messages with ethers. |
| Registry | Local Ethereum | `contracts/CertRegistry.sol` pins the issuer in the constructor. It authenticates issue and revoke and exposes the read-only verify function. |
| Employer | Off-chain | `scripts/verify.js` or the employer view hashes a local PDF and calls verify with the ID and candidate hash. |
| History | Off-chain observer | `shared/ledger.js` checks successful receipts, transaction inclusion, parent links and historical contract records. For each direct signed call it recovers the issuer from the transaction signature and event fields. |

The explorer scans this registry’s events from genesis through the selected head block. It shows a snapshot of successful direct calls from this project. Unrelated activity can create gaps in displayed block numbers. A parent hash refers to the preceding network block, which may belong to another application. The checks depend on the trusted local RPC and do not independently validate consensus. JSON export preserves public evidence only and cannot restore a stopped blockchain. No transaction is required to verify a document.

## Source and evidence

- `contracts/CertRegistry.sol` implements issue, verify and revoke.
- `shared/certificate.js` contains one set of byte hashing, typed-data and RPC helpers for both clients.
- `scripts/` contains the compiler, network setup, lab, deployment, verifier and console demo.
- `index.html`, `app.js` and `style.css` form the local demonstration interface.
- `test/crypto.test.js` checks hashing and signatures. `test/registry.test.js` exercises the EVM. Negative tests decode the expected Solidity error via static calls. Positive state changes are mined transactions.
- `DEMO.md` contains a speaking guide and questions. `evidence/` contains recorded output from an actual run. No application or test reads this evidence.

The browser and CLI checks in evidence are separate integration runs on temporary local deployments. The original review covered GitHub revision f3935ed. The evidence here was recorded after the fixes. Run the steps in this guide to reproduce them. The ZIP omits Git history and dependencies. To track a new extracted copy locally, run `git init` and `git status --short` and review the file list. The ignore rules exclude .env variants, generated files, keys and PDFs except the two synthetic fixtures. Never put private material in the project, overwrite the fixtures with real documents, or force-add secrets. No remote is required.

### Technical references

[EIP-712 specification](https://eips.ethereum.org/EIPS/eip-712) · [OpenZeppelin cryptography](https://docs.openzeppelin.com/contracts/5.x/api/utils/cryptography) · [ethers hashing](https://docs.ethers.org/v6/api/hashing/) · [Hardhat](https://hardhat.org/docs/)
