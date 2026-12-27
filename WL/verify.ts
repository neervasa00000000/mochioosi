import "server-only";
import { secp256k1 } from "@noble/curves/secp256k1";
import { keccak_256 } from "@noble/hashes/sha3";

function hexToBytes(value: string) {
  const hex = value.startsWith("0x") ? value.slice(2) : value;
  if (!/^[0-9a-fA-F]+$/.test(hex) || hex.length % 2) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++)
    out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function bytesToHex(bytes: Uint8Array) {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function ownershipMessage(wallet: string, issuedAt: string) {
  return (
    "Mochioosi allowlist ownership proof\nWallet: " +
    wallet.toLowerCase() +
    "\nIssued: " +
    issuedAt +
    "\nThis signature does not grant token access or spending rights."
  );
}

export function recoverPersonalSigner(message: string, signature: string) {
  const sig = hexToBytes(signature);
  if (!sig || sig.length !== 65) return null;
  const prefix = new TextEncoder().encode(
    "\x19Ethereum Signed Message:\n" + message.length,
  );
  const body = new TextEncoder().encode(message);
  const packed = new Uint8Array(prefix.length + body.length);
  packed.set(prefix);
  packed.set(body, prefix.length);
  const hash = keccak_256(packed);
  let recovery = sig[64];
  if (recovery >= 27) recovery -= 27;
  if (recovery !== 0 && recovery !== 1) return null;
  try {
    const publicKey = secp256k1.Signature.fromCompact(sig.slice(0, 64))
      .addRecoveryBit(recovery)
      .recoverPublicKey(hash)
      .toRawBytes(false);
    const uncompressed =
      publicKey.length === 65 ? publicKey.slice(1) : publicKey;
    return "0x" + bytesToHex(keccak_256(uncompressed).slice(-20));
  } catch {
    return null;
  }
}
