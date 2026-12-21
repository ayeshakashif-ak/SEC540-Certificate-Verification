# SEC 540 presentation guide

Allow four minutes for the live demonstration. Run `npm ci` before class. Keep the two synthetic PDFs handy. Start `npm run lab`, open http://127.0.0.1:5173/ and prepare a second PowerShell window in the same folder. Use a fresh passphrase and keep it off screen. Use `npm run demo` as a separate console demonstration if needed.

## 1. University and document integrity

**Show** the original PDF with grade A and the modified copy with grade B. Deploy with a passphrase and save the encrypted backup outside the project. Run the displayed approval command in your second terminal, then click **Check approval**. Explain that only the local university operator may enroll the deployment. Expand Registry details and issue the original.

**Say** “Our university finalizes the PDF, reads its exact bytes and computes a 256-bit SHA-256 digest. We look up that digest in the selected registry before generating a random certificate ID. The graduate receives the original PDF and that ID. The university signs the ID, hash and issue time together. Changing any of those fields invalidates that signature.”

Point to the digest and generated ID. Each is 32 bytes displayed as 64 hexadecimal digits after 0x. Only the digest depends on the PDF. Click **Sign and issue** again with the same file. Show the same ID and unchanged block number. The browser stops before generating a new ID or requesting a signature. The contract also prevents two simultaneous submissions from registering the same digest twice. Revocation keeps that digest reserved in this registry.

## 2. Signature and smart contract

**Show** the two different addresses in Registry details. In another terminal run `npm run demo` and compare the recovered signer with the authorized university in that same console run. The console uses its own deployment.

**Say** “The relayer sends the transaction and pays for gas. The university signs an EIP-712 message using its private key. The contract rebuilds the digest, recovers the signing address and compares it to the issuer fixed at deployment. A relayer can deliver an instruction but cannot change its signed contents.”

The four stages are SHA-256 over the PDF, Keccak-256 over the typed record and domain, ECDSA signing on secp256k1, and on-chain signer recovery. The EIP-712 digest is `keccak256(0x1901 || domainSeparator || hashStruct)`. The double bars mean byte concatenation. The domain includes the name, version, chain ID and verifying contract. Only the public address and signed data are needed for recovery.

## 3. Employer and revocation

**Show** the university portal on port 5173. Copy the ID and click **Open verifier portal**. In the new tab on port 5174, paste the ID and check the original and modified files under the same ID. Change one ID digit, check again, then restore it and verify the original file. Read out the block number. Revoke the ID in the issuer tab and return to the verifier. Watch the result update automatically. Click **Refresh** and compare the verdict with the newest explorer row.

**Say** “The employer computes the hash locally. The contract checks whether this ID exists, whether the hash matches and then whether the record is revoked. It returns one of four results. The original can still have the right hash after revocation, but the university has withdrawn its validity. Revocation preserves the record.”

**Open the blockchain explorer.** Expand Issued and Revoked. Read the actual block numbers. In a fresh lab with no intervening transactions, the parent hash of the revocation block matches the issuance block hash. Compare the unchanged PDF hash and changed state. Point to the recovered university address and the separate gas payer. Refresh the list after verifying once more. It should have the same number of rows. Export JSON as evidence. For a recovery demonstration, stop with Ctrl+C, rerun `npm run lab` in the same folder and choose **Resume registry**. Show that the revoked certificate and block hashes survived. Unlock the issuer with your passphrase.

**Say** “Certificate signs the ID, document hash and issue time. Revocation signs the ID and revocation time. The registry computes a Keccak-256 storage key from the random ID. It preserves the original record and changes only its state. An edited document under a revoked ID still returns Mismatch because the hash comparison comes first.”

To demonstrate the Node.js clients, leave the lab running. In another terminal, use `npm run issuer` and type `issue fixtures/original.pdf`. Open the printed verifier link. Use the new ID in that view and return to the issuer prompt to type `revoke <id>`. The CLI has its own deployment. See README.md for the independent employer command.

Use `npm test` to show the negative cases. The tests labeled 01 through 10 correspond to the assignment. Case 09 has two parts. In 09a, the network stays fixed while the contract address changes. In 09b, the address stays fixed while the chain ID changes. Both operations are tested in each case.

## Questions to rehearse

| Question | Short answer |
| --- | --- |
| Why is a hash alone insufficient? | Anyone can hash an edited file. The authorized signature binds a particular digest to the university. |
| Why use two hash algorithms? | SHA-256 fingerprints file bytes as specified in TP2. EIP-712 uses Keccak-256 to encode the signed Ethereum message. |
| What are r, s and v? | The ECDSA signature has two scalars, r and s. The recovery value v helps Ethereum identify the signing public key. OpenZeppelin enforces canonical low-s signatures. |
| Does EIP-712 alone stop replay? | No. It separates signing contexts. The contract also consumes each ID once and permits only one active-to-revoked transition. |
| Why is a second signature needed to revoke? | Granting a certificate and withdrawing it are different intentions. A different type name gives a different digest. |
| Why does verify skip another signature check? | Only authenticated issuance can create a record. Its hash and time cannot be edited. Verification reads that protected state and the current revocation flag. |
| What if the employer receives a fake registry link? | The trusted local app rejects deployments missing from the operator’s directory. A university must still establish its real identity independently. |
| Does a Valid result identify the holder? | It covers the exact registered file and its current status. The employer must separately check the holder's identity. |
| Can a valid certificate fail after saving it again? | Yes. Metadata or compression changes can alter the bytes. Ask for the original issued file. |
| What if the issuer key is stolen? | The contract would accept the stolen key's signatures. Production work would require protected signing, key rotation and incident recovery. |
| What costs gas? | Deployment, issuance and revocation change state. The employer uses a read-only RPC call without sending a transaction. |
