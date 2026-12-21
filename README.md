# Blockchain-Based Certificate Verification and Revocation Using Digital Signatures

SEC 540 • Ayesha Kashif (528), Warisha Ali (529), Aiman Fatima Soofi (530)

A local Ethereum prototype for one university. A graduate shares the original PDF and a random certificate ID. The employer checks those exact bytes against the university's registry without a wallet.

## Introduction

This update keeps the TP3 signing format (CertRegistry version 3) and adds a document hash index to the Solidity contract. Extract into a fresh folder and deploy a new demo registry once. Previously deployed contracts cannot acquire this check automatically. Keep any old lab and backup if you need its records. Resume the same updated registry for later sessions.

| Local portal | Address | Actions |
| --- | --- | --- |
| University | http://127.0.0.1:5173/ | Deploy, unlock the signing key, issue and revoke |
| Verifier | http://127.0.0.1:5174/ | Choose an approved registry, verify a PDF and inspect history |

The two ports have separate browser storage. Both portals read the same local chain and directory. The verifier has no signing or key management controls. The university signature authorizes writes. These local pages do not add a user login system.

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

## Live browser demonstration

1. Open http://127.0.0.1:5173/ on the lab machine. For the first run, enter a unique passphrase of at least 12 characters twice and click **Deploy demo registry**. Click **Save encrypted backup**. Store it outside the project and keep the passphrase separately.
2. In a second PowerShell window in the same project folder, run the full `npm run trust -- …` command displayed by your own new deployment. This is the operator’s approval. Never copy a trust command from a graduate or an untrusted website. In the original tab, click **Check approval**. Expand **Registry details** and compare the issuer and relayer addresses.
3. Under **Issue a certificate**, choose `fixtures/original.pdf` and click **Sign and issue**. Use **Copy issued ID** and save it. Keep the finalized PDF unchanged. Give the graduate the PDF and ID separately. Select the same PDF again, even under another filename. The existing ID appears and the block height stays unchanged.
4. Click **Open verifier portal**. To share its address, click **Copy verifier link**. The link selects the approved registry. Enter the ID and select the original file. Verify it, then try `fixtures/modified.pdf` under the same ID. The single changed byte represents a grade change from A to B. Change one hex digit in the ID and check the unknown ID. Restore the original ID and PDF, then verify again.
5. In the issuer tab, confirm the ID and click **Sign and revoke**. Return to the employer tab. The original result now shows **Revoked** at a later block. Issuing the same PDF again still returns the existing ID. **Refresh** in the explorer also rechecks the last ID and hash. The original PDF digest stays the same.
6. Expand the explorer rows. Compare the recovered issuer with the gas payer. Check the parent hash against the immediately preceding block. **Export JSON** saves the full public snapshot, even when the displayed list is filtered. Verification adds no block.
7. Stop with Ctrl+C, restart with `npm run lab` in the same folder and click **Resume registry**. Unlock signing with the same passphrase. Recheck the old ID. It remains revoked. Do not deploy a new registry to resume an existing one.

| Contract result | Meaning for this ID |
| --- | --- |
| Valid | An active, authorized record matches the supplied bytes. |
| Mismatch | The ID exists, but the PDF hash differs. This check runs before the revocation check. |
| Revoked | The PDF matches and the university revoked this ID. |
| NotFound | The registry has no record for this well-formed ID. |

A malformed ID, non-PDF input, missing deployment or unavailable node is an error. The app never converts a connection failure into a certificate result. Each result identifies the block queried. The visible tab rechecks the last ID and digest every 2.5 seconds, on return to the tab and on explorer refresh. A timeout or directory failure clears the verdict. Editing either input invalidates pending work. Results are snapshots and a screenshot can become outdated.

## University and employer in separate terminals

With the lab running, open another terminal in this directory. Run `npm run issuer`. The first run prompts for a new passphrase twice, deploys a separate registry and approves the locally created deployment. Later runs unlock that CLI issuer. Password prompts hide what you type. Open the printed verifier link on this machine to check records in the CLI registry.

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

The browser demo, the interactive issuer and the automated console demo use separate deployments. Use the same registry for both issuing and verifying any given certificate.

## Commands and versions

| Command | Purpose |
| --- | --- |
| `npm ci` | Install the exact package-lock.json dependency tree, including native platform packages. |
| `npm run compile` | Compile Solidity to build/CertRegistry.json with the pinned local solc-js, Cancun target and 200 optimizer runs. |
| `npm test` | Recompile and run Node's test runner with real signatures and Hardhat EVM calls. |
| `npm run demo` | Recompile, deploy, issue, verify, revoke and verify again. Print actual signer recovery, transaction hashes and receipt gas. |
| `npm run lab` | Start Hardhat on port 8545 and the university and verifier portals on ports 5173 and 5174. |
| `npm run issuer` | Create or unlock the encrypted CLI issuer on a running lab. |
| `npm run history -- <registry> <issuer>` | Fetch the selected registry’s public transactions as JSON. |
| `npm run build` | Compile and build separate browser bundles in dist/university and dist/verifier. Use the lab to serve both. A standalone static bundle lacks the trusted directory. |
| `npm run chain` and `npm run dev` | Alternative manual startup. Use one terminal per command instead of running the combined lab. Both approaches use the same saved blocks. Restart the portal process after source changes. |
| `npm run trust -- <registry> <issuer>` | Operator only. Check the independently confirmed deployment and save a local approval. |
| `npm run deploy -- <public-issuer-address>` | Optional. Deploy and approve for an existing independent test wallet on a running node. Prints a local URL. |
| `npm run verify -- <registry> <issuer> <id> <pdf-path>` | Query the running node in another terminal after compilation. Use public addresses from Registry details. Quote paths with spaces. |

Replace every angle-bracket placeholder with its actual value, including the brackets. If PowerShell blocks npm.ps1, run the same commands with npm.cmd. If ports are occupied, close the earlier lab or local node first.

This update was tested on Linux with Node.js 22.17.0 and npm 11.21.3. The project retains the earlier demo's five pinned dependencies.

| Package | Version | Responsibility |
| --- | --- | --- |
| hardhat | 3.22.0 | In-process EVM, local RPC, chains 31337 and 31338 |
| ethers | 6.17.0 | SHA-256, random IDs, wallets, EIP-712 and Ethereum calls |
| @openzeppelin/contracts | 5.4.0 | Solidity EIP712 and ECDSA implementations |
| solc | 0.8.30 | Local Solidity compiler matching the contract pragma |
| vite | 7.3.8 | Browser development server and bundle |

Hardhat provides the chain. The compiler script resolves OpenZeppelin from node_modules, which avoids a separate compiler download. Ethers connects directly to the Hardhat provider, so no ethers plugin or toolbox is necessary.

### Optional browser wallet

Start the lab. In another terminal deploy with the public address of an isolated test wallet. Open the URL printed by the deployment command, select that account and local chain 31337 in the wallet, then sign the typed messages. Hardhat account 0 pays for the transactions. The app never asks for a seed phrase. Never use real funds or a real university key. Click **Use connected wallet** to select the issuer. The built-in Hardhat accounts cannot be approved as university issuers because their development credentials are public.

## Why these implementation choices matter

- **PDF integrity.** Both clients read raw bytes. The header check only catches accidental file selection. It does not validate the PDF structure or scan the file. Re-exporting a visually identical document can change its hash.
- **Random IDs.** The university browser and CLI compute SHA-256 and look up `certificateIdByHash` before generating a random 32-byte ID. A match returns the existing ID without signing or submitting a transaction. An unavailable lookup stops issuance. The contract rejects a zero ID and permanently reserves the ID and hash. If two submissions race, the first successful transaction wins and the contract rejects a second ID for the same hash, even after revocation. This applies within one deployed registry. Independent deployments have separate records. Finalize the bytes before hashing. Adding the ID to the PDF afterward would change those bytes.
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

### Repeat the integration checks

The normal app and `npm test` require Node.js only. Optional end-to-end checks use Python 3 and Playwright for Chromium. Stop any running lab first. Each script starts an isolated lab with temporary state on the usual ports. Run from the project root after `npm ci`.

```powershell
npm run compile
python integration/issuer.py
python -m pip install playwright
python -m playwright install chromium
python integration/browser.py
```

The CLI check covers password rejection, signing after exit, missing trust and an inconsistent journal. The browser check exercises two tabs, a directory outage, browser backup recovery, status changes and a full node restart. Set `CHROMIUM_PATH` only if supplying your own Chromium executable.

## Architecture and evidence checks

| Component | Where it runs | Source and behavior |
| --- | --- | --- |
| University | Off-chain | `scripts/issuer.js` or `app.js` reads PDF bytes. `shared/certificate.js` computes SHA-256, checks for an existing ID, then generates an ID and signs only for a new hash. |
| Registry | Local Ethereum | `contracts/CertRegistry.sol` pins the issuer in the constructor. It authenticates issue and revoke and exposes the read-only verify function. |
| Employer | Off-chain | `scripts/verify.js` or `verifier.js` hashes a local PDF and calls verify with the ID and candidate hash. |
| History | Off-chain observer | `shared/ledger.js` checks successful receipts, transaction inclusion, parent links and historical contract records. For each direct signed call it recovers the issuer from the transaction signature and event fields. |

The explorer scans this registry’s events from genesis through the selected head block. It shows a snapshot of successful direct calls from this project. Unrelated activity can create gaps in displayed block numbers. A parent hash refers to the preceding network block, which may belong to another application. The checks depend on the trusted local RPC and do not independently validate consensus. JSON export preserves public evidence only and cannot restore a stopped blockchain. No transaction is required to verify a document.

## Source and evidence

- `contracts/CertRegistry.sol` implements issue, verify and revoke.
- `shared/certificate.js` contains one set of byte hashing, typed-data and RPC helpers for both clients.
- `scripts/` contains the compiler, network setup, lab, deployment, verifier and console demo.
- `index.html` and `app.js` run the university portal. The employer uses `verifier.html` and `verifier.js`. Both reuse `shared/portal.js`, `style.css` and the explorer.
- `test/crypto.test.js` checks hashing and signatures. `test/registry.test.js` exercises the EVM. Negative tests decode the expected Solidity error via static calls. Positive state changes are mined transactions.
- `DEMO.md` contains a speaking guide and questions. `evidence/` contains recorded output from an actual run. No application or test reads this evidence.

The browser and CLI checks in evidence are separate integration runs on temporary local deployments. The evidence was regenerated for the two portals and duplicate document checks. Run the steps in this guide to reproduce them. The ZIP omits Git history and dependencies. To track a new extracted copy locally, run `git init` and `git status --short` and review the file list. The ignore rules exclude .env variants, generated files, keys and PDFs except the two synthetic fixtures. Never put private material in the project, overwrite the fixtures with real documents, or force-add secrets. No remote is required.

### Technical references

[EIP-712 specification](https://eips.ethereum.org/EIPS/eip-712) · [OpenZeppelin cryptography](https://docs.openzeppelin.com/contracts/5.x/api/utils/cryptography) · [ethers hashing](https://docs.ethers.org/v6/api/hashing/) · [Hardhat](https://hardhat.org/docs/)
