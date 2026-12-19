import { Wallet, getAddress } from "ethers";

export async function protect(wallet, password, repeat) {
  if (password.trim().length < 12) throw new Error("Use a passphrase of at least 12 characters.");
  if (password !== repeat) throw new Error("Passphrases do not match.");
  return wallet.encrypt(password);
}

export async function recover(json, password, issuer) {
  let wallet;
  try {
    // Only accept the bounded ethers V3 format produced by this lab.
    if (json.length > 16384) throw new Error();
    const data = JSON.parse(json);
    const kdf = data.Crypto?.kdfparams;
    if (data.version !== 3 || data.Crypto.kdf !== "scrypt" ||
        kdf.n !== 131072 || kdf.r !== 8 || kdf.p !== 1 || kdf.dklen !== 32) throw new Error();
    wallet = await Wallet.fromEncryptedJson(json, password);
  } catch {
    throw new Error("Incorrect passphrase or unsupported encrypted backup.");
  }
  if (wallet.address !== getAddress(issuer)) throw new Error("Backup belongs to a different issuer.");
  return wallet;
}
