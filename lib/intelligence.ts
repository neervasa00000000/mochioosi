import type {
  Activity,
  Evidence,
  NetworkEdge,
  Transfer,
  WalletNode,
} from "./types";

export const SOL = "SOL";
export const SYSTEM = "11111111111111111111111111111111";
export const DUST_SOL = 0.00001;

export type ParsedTransaction = {
  blockTime: number | null;
  slot: number;
  transaction: {
    message: {
      accountKeys: { pubkey: string; signer: boolean }[];
      instructions: Instruction[];
    };
  };
  meta: {
    err: unknown;
    innerInstructions?: { instructions: Instruction[] }[];
    logMessages?: string[];
    preTokenBalances?: TokenBalance[];
    postTokenBalances?: TokenBalance[];
  } | null;
};
type Instruction = {
  programId: string;
  program?: string;
  parsed?: { type: string; info: Record<string, unknown> };
};
type TokenBalance = {
  accountIndex: number;
  mint: string;
  owner?: string;
  uiTokenAmount: { decimals: number; uiAmountString?: string };
};

export function parseTransaction(
  signature: string,
  raw: ParsedTransaction | null,
  wallet: string,
): Activity {
  if (!raw?.meta) {
    return {
      signature,
      timestamp: null,
      slot: raw?.slot ?? 0,
      status: "unavailable",
      kind: "activity",
      description: "Transaction details unavailable from this provider",
      signers: [],
      transfers: [],
      programs: [],
    };
  }
  const keys = raw.transaction.message.accountKeys;
  const tokenAccounts = new Map<string, TokenBalance>();
  for (const balance of [
    ...(raw.meta.preTokenBalances ?? []),
    ...(raw.meta.postTokenBalances ?? []),
  ]) {
    if (keys[balance.accountIndex])
      tokenAccounts.set(keys[balance.accountIndex].pubkey, balance);
  }
  const instructions = [
    ...raw.transaction.message.instructions,
    ...(raw.meta.innerInstructions?.flatMap((group) => group.instructions) ??
      []),
  ];
  const transfers: Transfer[] = [];
  if (!raw.meta.err) {
    for (const instruction of instructions) {
      const parsed = instruction.parsed;
      if (!parsed || !["transfer", "transferChecked"].includes(parsed.type))
        continue;
      const info = parsed.info;
      if (
        typeof info.source !== "string" ||
        typeof info.destination !== "string"
      )
        continue;
      if (
        instruction.program === "system" &&
        typeof info.lamports === "number"
      ) {
        transfers.push({
          source: info.source,
          destination: info.destination,
          mint: SOL,
          amount: info.lamports / 1e9,
          symbol: "SOL",
        });
      } else if (
        instruction.program === "spl-token" ||
        instruction.program === "spl-token-2022"
      ) {
        const source = tokenAccounts.get(info.source);
        const destination = tokenAccounts.get(info.destination);
        const token = info.tokenAmount as
          | { uiAmountString?: string; decimals?: number; amount?: string }
          | undefined;
        const decimals =
          token?.decimals ??
          source?.uiTokenAmount.decimals ??
          destination?.uiTokenAmount.decimals;
        const mint =
          typeof info.mint === "string"
            ? info.mint
            : (source?.mint ?? destination?.mint);
        const amount = token?.uiAmountString
          ? Number(token.uiAmountString)
          : decimals === undefined
            ? NaN
            : Number(token?.amount ?? info.amount) / 10 ** decimals;
        // Unresolved token accounts must not be presented as wallet owners.
        if (
          source?.owner &&
          destination?.owner &&
          mint &&
          Number.isFinite(amount) &&
          amount > 0
        ) {
          transfers.push({
            source: source.owner,
            destination: destination.owner,
            mint,
            amount,
            symbol: mint === "So11111111111111111111111111111111111111112" ? "WSOL" : mint.slice(0, 4) + "…" + mint.slice(-4),
          });
        }
      }
    }
  }
  const relevant = transfers.filter(
    (t) => t.source === wallet || t.destination === wallet,
  );
  const hasSwapInstruction =
    instructions.some((i) => /swap/i.test(i.parsed?.type ?? "")) ||
    raw.meta.logMessages?.some((line) =>
      /Program log: Instruction: (?:Swap|Route|SharedAccountsRoute)\b/.test(
        line,
      ),
    );
  const kind =
    relevant.length && hasSwapInstruction
      ? "swap"
      : relevant.length
        ? "transfer"
        : "activity";
  return {
    signature,
    timestamp: raw.blockTime,
    slot: raw.slot,
    status: raw.meta.err ? "failed" : "success",
    kind,
    description: raw.meta.err
      ? "Transaction failed"
      : kind === "swap"
        ? "Swap instruction with wallet transfers"
        : relevant.length
          ? relevant.length +
            (relevant.length === 1 ? " asset transfer" : " asset transfers")
          : "On-chain program interaction",
    signers: keys.filter((key) => key.signer).map((key) => key.pubkey),
    transfers,
    programs: [...new Set(instructions.map((i) => i.programId))],
  };
}

export function buildNetwork(
  address: string,
  activities: Activity[],
  classifications: Record<string, "service" | "wallet" | "unverified"> = {},
  includeDust = false,
  nativeMint = SOL,
  dustLimit = DUST_SOL,
) {
  const origin: WalletNode = {
    address,
    referenceAddress: address,
    label: "Starting wallet",
    role: "origin",
    evidence: [],
    sentSol: 0,
    receivedSol: 0,
    transactionCount: 0,
    firstSeen: null,
    lastSeen: null,
  };
  const nodes = new Map<string, WalletNode>([[address, origin]]);
  const edgeMap = new Map<string, NetworkEdge>();
  const received = new Map<string, Set<string>>();
  const sent = new Map<string, Set<string>>();
  let dustExcluded = 0;

  function node(peer: string) {
    if (!nodes.has(peer))
      nodes.set(peer, {
        address: peer,
        referenceAddress: address,
        label:
          classifications[peer] === "service"
            ? "Service / program account"
            : "Connected address",
        role: classifications[peer] ?? "unverified",
        evidence: [],
        sentSol: 0,
        receivedSol: 0,
        transactionCount: 0,
        firstSeen: null,
        lastSeen: null,
      });
    return nodes.get(peer)!;
  }
  function connect(
    source: string,
    target: string,
    kind: NetworkEdge["kind"],
    tx: Activity,
    sol: number,
  ) {
    const id = source + ":" + target + ":" + kind;
    const edge = edgeMap.get(id) ?? {
      id,
      source,
      target,
      kind,
      count: 0,
      sol: 0,
      signatures: [],
    };
    edge.sol += sol;
    if (edge.signatures.at(-1) !== tx.signature)
      edge.signatures.push(tx.signature);
    edge.count = edge.signatures.length;
    edgeMap.set(id, edge);
  }
  for (const tx of activities) {
    if (tx.status !== "success" || tx.confirmed === false) continue;
    for (const transfer of tx.transfers) {
      const outgoing = transfer.source === address;
      const incoming = transfer.destination === address;
      if ((!outgoing && !incoming) || transfer.source === transfer.destination)
        continue;
      if (
        !includeDust &&
        transfer.mint === nativeMint &&
        transfer.amount < dustLimit
      ) {
        dustExcluded++;
        continue;
      }
      const peer = outgoing ? transfer.destination : transfer.source;
      const item = node(peer);
      const amount = transfer.mint === nativeMint ? transfer.amount : 0;
      item.sentSol += incoming ? amount : 0;
      item.receivedSol += outgoing ? amount : 0;
      if (tx.timestamp !== null) {
        item.firstSeen = Math.min(item.firstSeen ?? tx.timestamp, tx.timestamp);
        item.lastSeen = Math.max(item.lastSeen ?? tx.timestamp, tx.timestamp);
      }
      const collection = outgoing ? sent : received;
      if (!collection.has(peer)) collection.set(peer, new Set());
      collection.get(peer)!.add(tx.signature);
      connect(transfer.source, transfer.destination, "transfer", tx, amount);
    }
    // Shared signers are evidence only when the starting wallet itself signed.
    if (tx.signers.includes(address)) {
      for (const signer of tx.signers.filter((s) => s !== address)) {
        node(signer);
        connect(address, signer, "cosigner", tx, 0);
      }
    }
  }
  for (const item of nodes.values()) {
    if (item.address === address) continue;
    const inbound = received.get(item.address) ?? new Set<string>();
    const outbound = sent.get(item.address) ?? new Set<string>();
    const signatures = [...new Set([...inbound, ...outbound])];
    item.transactionCount = signatures.length;
    const evidence: Evidence[] = [];
    if (signatures.length)
      evidence.push({
        type: "transfer",
        label: "Direct transfer",
        detail:
          signatures.length +
          " distinct transaction(s) with " +
          address.slice(0, 4) +
          "…" +
          address.slice(-4) +
          " in this scan.",
        signatures,
      });
    if (signatures.length > 1)
      evidence.push({
        type: "repeated",
        label: "Repeated transfers",
        detail:
          "More than one direct transaction was observed. Repeated payments can also be normal business activity.",
        signatures,
      });
    if (inbound.size && outbound.size)
      evidence.push({
        type: "reciprocal",
        label: "Transfers in both directions",
        detail:
          "This address both sent to and received from " +
          address.slice(0, 4) +
          "…" +
          address.slice(-4) +
          " within the scanned history.",
        signatures,
      });
    const signers = [...edgeMap.values()].find(
      (e) => e.kind === "cosigner" && e.target === item.address,
    );
    if (signers)
      evidence.push({
        type: "cosigner",
        label: "Shared transaction signer",
        detail:
          "Both addresses signed a transaction. A fee sponsor or service can also co-sign.",
        signatures: signers.signatures,
      });
    item.evidence = evidence;
  }
  // Keep the visual network bounded. Every inspected transaction remains in the activity list.
  const peers = [...nodes.values()]
    .filter((n) => n.address !== address)
    .sort(
      (a, b) =>
        b.transactionCount - a.transactionCount ||
        b.evidence.length - a.evidence.length,
    )
    .slice(0, 16);
  const visible = new Set([address, ...peers.map((n) => n.address)]);
  return {
    nodes: [origin, ...peers],
    edges: [...edgeMap.values()].filter(
      (e) => visible.has(e.source) && visible.has(e.target),
    ),
    dustExcluded,
  };
}

export function sharedFunderEvidence(
  nodes: WalletNode[],
  edges: NetworkEdge[],
) {
  const origin = nodes.find((node) => node.role === "origin")?.address;
  return nodes.map((node) => {
    const incoming = edges.filter(
      (edge) =>
        edge.kind === "transfer" &&
        edge.target === node.address &&
        edge.source !== origin,
    );
    const evidence: Evidence[] = [];
    for (const flow of incoming) {
      const sibling = edges.find(
        (edge) =>
          edge.kind === "transfer" &&
          edge.source === flow.source &&
          edge.target !== node.address &&
          edge.target !== flow.source,
      );
      if (sibling)
        evidence.push({
          type: "shared-funder",
          label: "Shared observed sender",
          detail:
            "The same address sent assets to this address and another address in this network. A common service can cause this pattern.",
          signatures: [...new Set([...flow.signatures, ...sibling.signatures])],
        });
    }
    return {
      ...node,
      evidence: [
        ...node.evidence.filter((e) => e.type !== "shared-funder"),
        ...evidence,
      ],
    };
  });
}
