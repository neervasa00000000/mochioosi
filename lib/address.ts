import { decodePositions } from "./history";
import bs58 from "bs58";
import type { ChainId } from "./chains";
import { sha256 } from "./sha256";

const BECH32 = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";

function polymod(values: number[]) {
  const generators = [
    0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3,
  ];
  let chk = 1;
  for (const value of values) {
    const top = chk >>> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ value;
    for (let i = 0; i < 5; i++) if ((top >>> i) & 1) chk ^= generators[i];
  }
  return chk >>> 0;
}

function hrpExpand(hrp: string) {
  const values: number[] = [];
  for (const char of hrp) values.push(char.charCodeAt(0) >> 5);
  values.push(0);
  for (const char of hrp) values.push(char.charCodeAt(0) & 31);
  return values;
}

function convertBits(data: number[], from: number, to: number, pad: boolean) {
  let acc = 0;
  let bits = 0;
  const out: number[] = [];
  const max = (1 << to) - 1;
  for (const value of data) {
    if (value < 0 || value >> from) return null;
    acc = (acc << from) | value;
    bits += from;
    while (bits >= to) {
      bits -= to;
      out.push((acc >> bits) & max);
    }
  }
  if (pad) {
    if (bits) out.push((acc << (to - bits)) & max);
  } else if (bits >= from || (acc << (to - bits)) & max) {
    return null;
  }
  return out;
}

function validBech32(address: string) {
  const lower = address.toLowerCase();
  if (address !== lower && address !== address.toUpperCase()) return false;
  const pos = lower.lastIndexOf("1");
  if (pos < 1 || pos + 7 > lower.length || lower.length > 90) return false;
  const hrp = lower.slice(0, pos);
  if (hrp !== "bc") return false;
  const data: number[] = [];
  for (const char of lower.slice(pos + 1)) {
    const index = BECH32.indexOf(char);
    if (index === -1) return false;
    data.push(index);
  }
  const checksum = polymod([...hrpExpand(hrp), ...data]);
  const spec =
    checksum === 1 ? "bech32" : checksum === 0x2bc830a3 ? "bech32m" : "";
  if (!spec) return false;
  const payload = data.slice(0, -6);
  const version = payload[0];
  const program = convertBits(payload.slice(1), 5, 8, false);
  if (program === null || version > 16) return false;
  if (version === 0 && spec !== "bech32") return false;
  if (version !== 0 && spec !== "bech32m") return false;
  if (version === 0 && program.length !== 20 && program.length !== 32)
    return false;
  if (version !== 0 && (program.length < 2 || program.length > 40))
    return false;
  return true;
}

function validBase58Check(address: string) {
  if (address.length < 26 || address.length > 35) return false;
  if (!/^[13][1-9A-HJ-NP-Za-km-z]+$/.test(address)) return false;
  try {
    const decoded = bs58.decode(address);
    if (decoded.length !== 25) return false;
    if (decoded[0] !== 0x00 && decoded[0] !== 0x05) return false;
    const payload = decoded.slice(0, 21);
    const checksum = decoded.slice(21);
    const hash = sha256(sha256(payload));
    return checksum.every((byte, index) => byte === hash[index]);
  } catch {
    return false;
  }
}

export function validSolanaAddress(value: unknown): value is string {
  if (typeof value !== "string" || value.length < 32 || value.length > 44)
    return false;
  try {
    return bs58.decode(value).length === 32;
  } catch {
    return false;
  }
}

export function validBitcoinAddress(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const address = value.trim();
  return validBech32(address) || validBase58Check(address);
}

export function validEthereumAddress(value: unknown): value is string {
  return typeof value === "string" && /^0x[0-9a-fA-F]{40}$/.test(value.trim());
}

export function detectChain(value: unknown): ChainId | null {
  if (typeof value !== "string") return null;
  const address = value.trim();
  if (validEthereumAddress(address)) return "ethereum";
  if (validBitcoinAddress(address)) return "bitcoin";
  if (validSolanaAddress(address)) return "solana";
  return null;
}

export function normalizeAddress(value: string, chain = detectChain(value)) {
  const address = value.trim();
  if (chain === "ethereum") return address.toLowerCase();
  if (chain === "bitcoin" && address.toLowerCase().startsWith("bc1"))
    return address.toLowerCase();
  return address;
}

export function validAddress(value: unknown): value is string {
  return detectChain(value) !== null;
}

export function validCursor(value: string | null, chain?: ChainId | null) {
  if (!value) return true;
  if (value.length > (chain === "ethereum" ? 256 : 128)) return false;
  if (chain === "ethereum") {
    if (/^\d{1,12}$/.test(value)) return true;
    if (!/^[A-Za-z0-9_-]{8,256}$/.test(value)) return false;
    try {
      const json =
        typeof Buffer !== "undefined"
          ? Buffer.from(value.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8")
          : atob(value.replace(/-/g, "+").replace(/_/g, "/"));
      const parsed = JSON.parse(json) as unknown;
      if (Array.isArray(parsed)) {
        decodePositions(value);
        return true;
      }
      return (
        typeof (parsed as { block_number?: unknown })?.block_number === "number"
      );
    } catch {
      return false;
    }
  }
  if (chain === "bitcoin") return /^[0-9a-fA-F]{64}$/.test(value);
  if (chain === "solana" || !chain) {
    try {
      return value.length <= 88 && bs58.decode(value).length === 64;
    } catch {
      return false;
    }
  }
  return false;
}

export function addressError(input = "") {
  if (/\.(eth|sol)$/i.test(input)) return "Copy the public address from your wallet’s Receive screen. Name lookup is unavailable here.";
  if (/^(0x)?[0-9a-f]{64}$/i.test(input)) return "This looks like a transaction ID. Paste the wallet address that sent or received the transfer.";
  return "Enter a valid Solana, Bitcoin, or Ethereum address.";
}
