# Blockchain-Based Certificate Verification and Revocation Using Digital Signatures

SEC 540 • Ayesha Kashif (528), Warisha Ali (529), Aiman Fatima Soofi (530)

A local Ethereum prototype for one university. A graduate shares the original PDF and a random certificate ID. The employer checks those exact bytes against the university's registry without a wallet. This implements the issuance, verification and revocation flow in TP2 sections 3, 6 and 7.

## Start here

This release uses CertRegistry version 3. Deploy a new registry after upgrading. Earlier signing formats and addresses are not interchangeable.

Install Node.js 24 with npm. Extract the ZIP and open PowerShell or a terminal in the folder containing package.json. Keep the folder on a local drive. Run these commands in order.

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

1. Open http://127.0.0.1:5173/ and click **Deploy demo registry**. Keep this tab open without reloading. The issuer key exists only in this tab's memory. Expand **Registry details** to compare the issuer and transaction relayer.
2. Under **Issue a certificate**, choose `fixtures/original.pdf` and click **Sign and issue**. Save the generated ID. The app fills both other ID boxes for you. The issuer should give this ID to the graduate separately from the finalized PDF.
3. Choose that same file under **Verify a certificate** and click **Verify certificate**. Read the result and SHA-256 digest. Now choose `fixtures/modified.pdf` using the same ID. The only changed byte is the grade, from A to B. Do not issue the changed file.
4. Change the last hex digit of the ID in the verification box to another digit, keeping the length. Verify for an unknown ID. Restore the issued ID with **Copy issued ID**. You can also use **Copy verifier link** in Registry details and open it in a second tab on this machine. That tab only needs the ID and file to verify.
5. In the original tab, confirm the issued ID under **Revoke a certificate**. Click **Sign and revoke** and accept the confirmation. Verify the original PDF again. Repeat the revocation to see the duplicate guard.
6. Open **Blockchain explorer** below the actions. Expand the deployment, issuance and revocation rows. Compare the recovered signer with the university and the gas payer. Compare a block’s parent hash with the preceding block hash. Use **Refresh** to see activity from another client, filter by ID or transaction, then **Export JSON** for the whole registry snapshot. The filter only controls the display. Verification reads state and adds no row.
7. Stop the lab with Ctrl+C. All local blockchain state disappears. A new run needs a fresh deployment and issuance.

| Contract result | Meaning for this ID |
| --- | --- |
| Valid | An active, authorized record matches the supplied bytes. |
| Mismatch | The ID exists, but the PDF hash differs. This check runs before the revocation check. |
| Revoked | The PDF matches and the university revoked this ID. |
| NotFound | The registry has no record for this well-formed ID. |

A malformed ID, non-PDF input, missing deployment or unavailable node is an error. The app never converts a connection failure into a certificate result. Verification reflects the block queried. Check again before relying on an older result.

## University and employer in separate terminals

With the lab running, open another terminal in this directory. Run `npm run issuer` to deploy a separate registry with its own temporary issuer key. Leave the issuer process open. Copy its local verifier link into a browser on this machine to see a read-only view. Do not deploy another registry in that tab.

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

The university can use any synthetic PDF path, including a quoted path with spaces. The interactive revoke command executes immediately. The signing key is lost at exit. The chain and public history remain available until the lab stops.

An employer in a third terminal can independently run the following commands while the lab is up. No private key or wallet is needed. Use the trusted public registry and issuer addresses printed by the university for this session.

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
| `npm run lab` | Start the Hardhat RPC on loopback port 8545 and Vite on loopback port 5173 together. |
| `npm run issuer` | Interactive Node.js issuer and signer on a running lab. |
| `npm run history -- <registry> <issuer>` | Fetch the selected registry’s public transactions as JSON. |
| `npm run build` | Compile and bundle the browser client into dist. A bundle still needs the local RPC. |
| `npm run chain` and `npm run dev` | Alternative manual startup. Use one terminal per command instead of running the combined lab. The standalone Hardhat node prints disposable development credentials. Keep that terminal out of screenshots. |
| `npm run deploy -- <public-issuer-address>` | Optional. Deploy for an existing local test wallet on a running node. Prints a local URL. |
| `npm run verify -- <registry> <issuer> <id> <pdf-path>` | Query the running node in another terminal after compilation. Use public addresses from Registry details. Quote paths with spaces. |

Replace every angle-bracket placeholder with its actual value, including the brackets. If PowerShell blocks npm.ps1, run the same commands with npm.cmd. If ports are occupied, close the earlier lab or local node first.

Tested on Linux with Node.js 24.24.0 and npm 11.21.3. Use Node 24.x. The project retains the earlier demo's five pinned dependencies.

| Package | Version | Responsibility |
| --- | --- | --- |
| hardhat | 3.22.0 | In-process EVM, local RPC, chains 31337 and 31338 |
| ethers | 6.17.0 | SHA-256, random IDs, wallets, EIP-712 and Ethereum calls |
| @openzeppelin/contracts | 5.4.0 | Solidity EIP712 and ECDSA implementations |
| solc | 0.8.30 | Local Solidity compiler matching the contract pragma |
| vite | 7.3.8 | Browser development server and bundle |

Hardhat provides the chain. The compiler script resolves OpenZeppelin from node_modules, which avoids a separate compiler download. Ethers connects directly to the Hardhat provider, so no ethers plugin or toolbox is necessary.

### Optional browser wallet

Start the lab. In another terminal deploy with the public address of an isolated test wallet. Open the URL printed by the deployment command, select that account and local chain 31337 in the wallet, then sign the typed messages. Hardhat account 0 pays for the transactions. The app never asks for a seed phrase. Never use real funds or a real university key. The disposable classroom mode is the simplest presentation route.

## Why these implementation choices matter

- **PDF integrity.** Both clients read raw bytes. The header check only catches accidental file selection. It does not validate the PDF structure or scan the file. Re-exporting a visually identical document can change its hash.
- **Random IDs.** The app draws 32 random bytes independently of personal data. The contract rejects zero and permanently reserves each issued ID. Different IDs may refer to identical files. Finalize the bytes before hashing. Adding the ID to the PDF afterward would change those bytes.
- **Signed time.** The issuer takes the latest local block's timestamp in Unix seconds. An idle chain can lag the wall clock. Solidity rejects zero and future times. This time is a signed claim, distinct from the block that records the transaction.
- **Separate instructions.** The signed types are `Certificate(bytes32 certId,bytes32 docHash,uint64 issuedAt)` and `Revocation(bytes32 certId,uint64 revokedAt)`. Each operation has its own type hash. A revocation time must be at least the recorded issue time and no later than the current block. The signed revocation time appears in the Revoked event.
- **Trusted signer.** The deployment constructor pins one nonzero issuer address. OpenZeppelin reconstructs the EIP-712 digest and recovers the ECDSA signer on secp256k1. Both writes require equality with the immutable issuer. Anyone can relay a signed instruction. An issuer transaction with an invalid signature fails too.
- **Domain and replay.** Domain name CertRegistry, version 3, current chain ID and registry address separate this format from the earlier demo and other deployments. Reusing an ID fails even after revocation. A second revocation fails. These irreversible state transitions prevent duplicate execution inside the same domain. There is no expiry for an unused signed instruction. Anyone holding one can submit it.
- **Status and privacy.** The mapping key is Keccak-256 of the 32 raw ID bytes. Each record stores the SHA-256 digest, signed issue time and state (Absent, Active or Revoked). The original ID is public in events and calldata. Hashing the ID does not conceal it. The signature remains visible in transaction calldata. Files, names, grades and keys stay off-chain. Hashes can still link identical documents. The university signature authenticates the record, while the truth of the academic claim depends on university procedures.

### Trust and scope

Treat the registry and issuer addresses as trusted configuration supplied through a university channel. A link supplied solely by a document holder can point to their own registry. The app checks chain ID, deployed code presence and the reported issuer, but cannot establish an institution's real identity independently. Use the local node only on a trusted machine. A development chain can be reset or manipulated. Resetting to the same chain ID and contract address with the same key also recreates the signing domain. Use fresh disposable issuers for each lab.

TP2 assumes one issuer and an honest local development chain. Production deployment, issuer key compromise, key rotation, consensus attacks and a production university portal are outside this classroom prototype. The browser demo loses its temporary key on reload. Verification remains possible until the node stops. Start a fresh registry at the base URL if the key is lost.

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

The browser and CLI checks in evidence are separate integration runs on temporary local deployments. Run the steps in this guide to reproduce them. The ZIP omits Git history and dependencies. To track a new extracted copy locally, run `git init` and `git status --short` and review the file list. The ignore rules exclude .env variants, generated files, keys and PDFs except the two synthetic fixtures. Never put private material in the project, overwrite the fixtures with real documents, or force-add secrets. No remote is required.

### Technical references

[EIP-712 specification](https://eips.ethereum.org/EIPS/eip-712) · [OpenZeppelin cryptography](https://docs.openzeppelin.com/contracts/5.x/api/utils/cryptography) · [ethers hashing](https://docs.ethers.org/v6/api/hashing/) · [Hardhat](https://hardhat.org/docs/)
