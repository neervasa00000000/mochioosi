import { Buffer } from "buffer";
import {
  PublicKey,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import {
  PUMP_AMM_PROGRAM,
  PUMP_PROGRAM,
  STAKE_PROGRAM,
  TOKEN_2022_PROGRAM,
  TOKEN_PROGRAM,
  type RecoverItem,
} from "./recover-classify";
import {
  PUMP_CLAIM_CASHBACK,
  PUMP_CLOSE_ACCUMULATOR,
  pumpAddresses,
} from "./recover-pump-ix";
import { PERMIT2 } from "./recover-eth-spenders";

const TOKEN_PROGRAMS = new Set([TOKEN_PROGRAM, TOKEN_2022_PROGRAM]);
const PUMP_PROGRAMS = new Set([PUMP_PROGRAM, PUMP_AMM_PROGRAM]);
const MAX_INSTRUCTIONS = 8;

function burnData(rawAmount: string) {
  const data = Buffer.alloc(9);
  data[0] = 8;
  data.writeBigUInt64LE(BigInt(rawAmount), 1);
  return [...data];
}

function tokenInstruction(
  programId: string,
  keys: { pubkey: string; isSigner: boolean; isWritable: boolean }[],
  data: number[],
) {
  return new TransactionInstruction({
    programId: new PublicKey(programId),
    keys: keys.map((key) => ({
      pubkey: new PublicKey(key.pubkey),
      isSigner: key.isSigner,
      isWritable: key.isWritable,
    })),
    data: Buffer.from(data),
  });
}

export function instructionsForItems(owner: string, items: RecoverItem[]) {
  const instructions: TransactionInstruction[] = [];
  const closing = new Set(
    items
      .filter((item) => item.actionable && (item.kind === "burn" || item.kind === "close"))
      .map((item) => item.account),
  );
  for (const item of items) {
    if (!item.actionable) continue;
    if (item.kind === "excess-rent" && item.programId && !closing.has(item.account)) {
      instructions.push(
        tokenInstruction(
          item.programId,
          [
            { pubkey: item.account, isSigner: false, isWritable: true },
            { pubkey: owner, isSigner: false, isWritable: true },
            { pubkey: owner, isSigner: true, isWritable: false },
          ],
          [38],
        ),
      );
    }
    if (item.kind === "burn" && item.programId && item.mint && item.rawAmount) {
      if (item.delegate) {
        instructions.push(
          tokenInstruction(
            item.programId,
            [
              { pubkey: item.account, isSigner: false, isWritable: true },
              { pubkey: owner, isSigner: true, isWritable: false },
            ],
            [5],
          ),
        );
      }
      instructions.push(
        tokenInstruction(
          item.programId,
          [
            { pubkey: item.account, isSigner: false, isWritable: true },
            { pubkey: item.mint, isSigner: false, isWritable: true },
            { pubkey: owner, isSigner: true, isWritable: false },
          ],
          burnData(item.rawAmount),
        ),
      );
      instructions.push(
        tokenInstruction(
          item.programId,
          [
            { pubkey: item.account, isSigner: false, isWritable: true },
            { pubkey: owner, isSigner: false, isWritable: true },
            { pubkey: owner, isSigner: true, isWritable: false },
          ],
          [9],
        ),
      );
    }
    if (item.kind === "pump-claim" && item.programId) {
      const addresses = pumpAddresses(owner, item.programId);
      if (item.programId === PUMP_PROGRAM && Number(item.tokenAmount || "0") > 0) {
        instructions.push(
          new TransactionInstruction({
            programId: new PublicKey(item.programId),
            keys: [
              { pubkey: new PublicKey(owner), isSigner: true, isWritable: true },
              { pubkey: new PublicKey(addresses.account), isSigner: false, isWritable: true },
              {
                pubkey: new PublicKey("11111111111111111111111111111111"),
                isSigner: false,
                isWritable: false,
              },
              {
                pubkey: new PublicKey(addresses.eventAuthority),
                isSigner: false,
                isWritable: false,
              },
              { pubkey: new PublicKey(item.programId), isSigner: false, isWritable: false },
            ],
            data: PUMP_CLAIM_CASHBACK,
          }),
        );
      }
      if (item.closeable) {
        instructions.push(
          new TransactionInstruction({
            programId: new PublicKey(item.programId),
            keys: [
              { pubkey: new PublicKey(owner), isSigner: true, isWritable: true },
              { pubkey: new PublicKey(addresses.account), isSigner: false, isWritable: true },
              {
                pubkey: new PublicKey(addresses.eventAuthority),
                isSigner: false,
                isWritable: false,
              },
              { pubkey: new PublicKey(item.programId), isSigner: false, isWritable: false },
            ],
            data: PUMP_CLOSE_ACCUMULATOR,
          }),
        );
      }
    }
    if (item.kind === "revoke" && item.programId) {
      instructions.push(
        tokenInstruction(
          item.programId,
          [
            { pubkey: item.account, isSigner: false, isWritable: true },
            { pubkey: owner, isSigner: true, isWritable: false },
          ],
          [5],
        ),
      );
    }
    if (
      (item.kind === "close" || item.kind === "unwrap") &&
      item.programId
    ) {
      if (item.kind === "close" && item.delegate) {
        instructions.push(
          tokenInstruction(
            item.programId,
            [
              { pubkey: item.account, isSigner: false, isWritable: true },
              { pubkey: owner, isSigner: true, isWritable: false },
            ],
            [5],
          ),
        );
      }
      instructions.push(
        tokenInstruction(
          item.programId,
          [
            { pubkey: item.account, isSigner: false, isWritable: true },
            { pubkey: owner, isSigner: false, isWritable: true },
            { pubkey: owner, isSigner: true, isWritable: false },
          ],
          [9],
        ),
      );
    }
    if (item.kind === "stake-withdraw") {
      const data = Buffer.alloc(12);
      data.writeUInt32LE(4, 0);
      data.writeBigUInt64LE(BigInt(item.lamports), 4);
      instructions.push(
        new TransactionInstruction({
          programId: new PublicKey(STAKE_PROGRAM),
          keys: [
            { pubkey: new PublicKey(item.account), isSigner: false, isWritable: true },
            { pubkey: new PublicKey(owner), isSigner: false, isWritable: true },
            { pubkey: new PublicKey("SysvarC1ock11111111111111111111111111111111"), isSigner: false, isWritable: false },
            { pubkey: new PublicKey("SysvarStakeHistory1111111111111111111111111"), isSigner: false, isWritable: false },
            { pubkey: new PublicKey(owner), isSigner: true, isWritable: false },
          ],
          data,
        }),
      );
    }
  }
  return instructions;
}

export function buildRecoverTransactions(
  owner: string,
  items: RecoverItem[],
  blockhash: string,
) {
  const instructions = instructionsForItems(owner, items);
  const batches: string[] = [];
  for (let index = 0; index < instructions.length; index += MAX_INSTRUCTIONS) {
    const transaction = new Transaction({
      feePayer: new PublicKey(owner),
      recentBlockhash: blockhash,
    });
    transaction.add(...instructions.slice(index, index + MAX_INSTRUCTIONS));
    batches.push(
      transaction
        .serialize({ requireAllSignatures: false, verifySignatures: false })
        .toString("base64"),
    );
  }
  return batches;
}

export function inspectSignedRecoverTransaction(
  serialized: string,
  owner: string,
) {
  const raw = Buffer.from(serialized, "base64");
  if (raw.length < 64 || raw.length > 1232)
    throw new Error("The signed transaction is the wrong size.");
  const transaction = Transaction.from(raw);
  if (transaction.feePayer?.toBase58() !== owner)
    throw new Error("The transaction fee payer must be the connected wallet.");
  if (!transaction.signatures.some((entry) => entry.publicKey.toBase58() === owner && entry.signature))
    throw new Error("The connected wallet has not signed this transaction.");
  if(transaction.signatures.length!==1||!transaction.verifySignatures())throw new Error("Invalid recovery signature.");
  if (!transaction.instructions.length||transaction.instructions.length>MAX_INSTRUCTIONS)
    throw new Error("The transaction has no recoverable instructions.");
  for (const instruction of transaction.instructions) {
    const program = instruction.programId.toBase58();
    if (TOKEN_PROGRAMS.has(program)) {
      const opcode = instruction.data[0];
      if (opcode !== 5 && opcode !== 8 && opcode !== 9 && opcode !== 38)
        throw new Error("Only revoke, burn, close and excess-rent instructions are allowed.");
      const accounts = instruction.keys.map((key) => key.pubkey.toBase58());
      if (opcode === 5 && (accounts[1] !== owner || !instruction.keys[1]?.isSigner))
        throw new Error("Revoke must be signed by the token account owner.");
      if (
        opcode === 8 &&
        (accounts[2] !== owner || !instruction.keys[2]?.isSigner || instruction.data.length !== 9)
      )
        throw new Error("Burns must be signed by the token account owner.");
      if (
        opcode === 9 &&
        (accounts[1] !== owner || accounts[2] !== owner || !instruction.keys[2]?.isSigner)
      )
        throw new Error("Closed account rent must return to the connected wallet.");
      if (
        opcode === 38 &&
        (accounts[1] !== owner || accounts[2] !== owner || !instruction.keys[2]?.isSigner)
      )
        throw new Error("Extra rent must return to the connected wallet.");
      continue;
    }
    if (PUMP_PROGRAMS.has(program)) {
      const data = Buffer.from(instruction.data);
      const claim = data.equals(PUMP_CLAIM_CASHBACK);
      const close = data.equals(PUMP_CLOSE_ACCUMULATOR);
      if (!claim && !close)
        throw new Error("Only Pump.fun cashback claims and reward-account closes are allowed.");
      const accounts = instruction.keys.map((key) => key.pubkey.toBase58());
      if (accounts[0] !== owner || !instruction.keys[0]?.isSigner)
        throw new Error("Pump.fun recover actions must be signed by the connected wallet.");
      if (claim && program !== PUMP_PROGRAM)
        throw new Error("PumpSwap cashback claims are not relayed yet.");
      continue;
    }
    if (program === STAKE_PROGRAM) {
      if (instruction.data.readUInt32LE(0) !== 4)
        throw new Error("Only stake withdrawals are allowed.");
      const accounts = instruction.keys.map((key) => key.pubkey.toBase58());
      if (accounts[1] !== owner || accounts[4] !== owner)
        throw new Error("Withdrawn stake must return to the connected wallet.");
      continue;
    }
    throw new Error("The transaction contains an unexpected program.");
  }
  return transaction;
}

export function encodeApproveZero(spender: string) {
  const clean = spender.toLowerCase().replace(/^0x/, "");
  if (!/^[0-9a-f]{40}$/.test(clean)) throw new Error("Spender address is invalid.");
  return "0x095ea7b3" + clean.padStart(64, "0") + "0".repeat(64);
}

export function encodeClearNftApproval(tokenId: string) {
  if (!/^[0-9]+$/.test(tokenId)) throw new Error("NFT token id is invalid.");
  const id = BigInt(tokenId);
  if (id < 0n || id >= 2n ** 256n) throw new Error("NFT token id is invalid.");
  return "0x095ea7b3" + "0".repeat(64) + id.toString(16).padStart(64, "0");
}

export function encodeSetApprovalForAllFalse(operator: string) {
  const clean = operator.toLowerCase().replace(/^0x/, "");
  if (!/^[0-9a-f]{40}$/.test(clean)) throw new Error("Operator address is invalid.");
  return "0xa22cb465" + clean.padStart(64, "0") + "0".repeat(64);
}

export function ethereumRevokeCall(item: {
  kind: string;
  account: string;
  spender?: string;
  tokenId?: string;
}) {
  if (item.tokenId)
    return { to: item.account, data: encodeClearNftApproval(item.tokenId) };
  if (item.kind === "operator")
    return {
      to: item.account,
      data: encodeSetApprovalForAllFalse(item.spender || ""),
    };
  if (item.kind === "permit2")
    return {
      to: PERMIT2,
      data: encodePermit2Zero(item.account, item.spender || ""),
    };
  return { to: item.account, data: encodeApproveZero(item.spender || "") };
}

export function readRevertReason(message = "", data = "") {
  const fromMessage = message.match(/execution reverted:?\s*(.*)$/i)?.[1]?.trim();
  if (fromMessage) return fromMessage.replace(/\.$/, "");
  if (data.startsWith("0x08c379a0") && data.length >= 138) {
    try {
      const raw = Buffer.from(data.slice(2), "hex");
      const length = Number(raw.readBigUInt64BE(4 + 32 + 24));
      const text = raw.subarray(4 + 64, 4 + 64 + length).toString("utf8").trim();
      if (text) return text;
    } catch {
      /* Fall through to the generic rejection. */
    }
  }
  return "The contract rejected this revoke";
}

export function encodePermit2Zero(token: string, spender: string) {
  const cleanToken = token.toLowerCase().replace(/^0x/, "");
  const cleanSpender = spender.toLowerCase().replace(/^0x/, "");
  if (!/^[0-9a-f]{40}$/.test(cleanToken) || !/^[0-9a-f]{40}$/.test(cleanSpender))
    throw new Error("Permit2 revoke addresses are invalid.");
  return (
    "0x87517c45" +
    cleanToken.padStart(64, "0") +
    cleanSpender.padStart(64, "0") +
    "0".repeat(64) +
    "0".repeat(64)
  );
}
