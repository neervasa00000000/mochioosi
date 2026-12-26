import { Buffer } from "buffer";
import { PublicKey } from "@solana/web3.js";

export const PUMP_CLAIM_CASHBACK = Buffer.from([
  37, 58, 35, 126, 190, 53, 228, 197,
]);
export const PUMP_CLOSE_ACCUMULATOR = Buffer.from([
  249, 69, 164, 218, 150, 103, 84, 138,
]);

function pda(programId: string, seeds: Buffer[]) {
  return PublicKey.findProgramAddressSync(seeds, new PublicKey(programId))[0];
}

export function pumpAddresses(wallet: string, programId: string) {
  const user = new PublicKey(wallet);
  return {
    account: pda(programId, [
      Buffer.from("user_volume_accumulator"),
      user.toBuffer(),
    ]).toBase58(),
    eventAuthority: pda(programId, [Buffer.from("__event_authority")]).toBase58(),
  };
}

export function parsePumpAccumulator(data: Buffer, includeStable: boolean) {
  if (data.length < 82) return null;
  const readU64 = (offset: number) =>
    data.length >= offset + 8 ? data.readBigUInt64LE(offset) : 0n;
  return {
    unclaimedTokens: readU64(41),
    cashbackLamports: readU64(74),
    stableCashback: includeStable ? readU64(90) : 0n,
  };
}
