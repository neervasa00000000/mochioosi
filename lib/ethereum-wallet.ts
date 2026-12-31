export type EthereumProvider = {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
  on?: (event: string, listener: (value: any) => void) => void;
  removeListener?: (event: string, listener: (value: any) => void) => void;
};

export type DetectedWallet = { name: string; provider: EthereumProvider };

export function isEthereumProvider(value: unknown): value is EthereumProvider {
  return !!value && typeof (value as EthereumProvider).request === "function";
}

export function legacyWallets(value: unknown): DetectedWallet[] {
  const injected = value as { providers?: unknown[] } | undefined;
  const candidates = Array.isArray(injected?.providers)
    ? injected.providers
    : [value];
  const seen = new Set<unknown>();
  return candidates
    .filter((entry): entry is EthereumProvider => {
      if (!isEthereumProvider(entry) || seen.has(entry)) return false;
      seen.add(entry);
      return true;
    })
    .map((provider) => {
      const flags = provider as EthereumProvider & {
        isBraveWallet?: boolean;
        isPhantom?: boolean;
        isMetaMask?: boolean;
        isRabby?: boolean;
      };
      return {
        provider,
        name: flags.isBraveWallet
          ? "Brave Wallet"
          : flags.isPhantom
            ? "Phantom"
            : flags.isRabby
              ? "Rabby"
              : flags.isMetaMask
                ? "MetaMask"
                : "Browser wallet",
      };
    });
}

/** A connection timeout never repeats a wallet prompt or submits a transaction. */
export async function connectEthereumWallet(
  provider: EthereumProvider,
  timeoutMs = 45_000,
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      (async () => {
        const accounts = await provider.request({
          method: "eth_requestAccounts",
        });
        if (
          !Array.isArray(accounts) ||
          typeof accounts[0] !== "string" ||
          !/^0x[0-9a-f]{40}$/i.test(accounts[0])
        )
          throw new Error(
            "Choose an Ethereum account in your wallet extension.",
          );
        const chain = await provider.request({ method: "eth_chainId" });
        if (typeof chain !== "string" || !/^0x[0-9a-f]+$/i.test(chain))
          throw new Error(
            "The wallet did not return a valid network. Unlock it and try again.",
          );
        return { address: accounts[0], chain };
      })(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () =>
            reject(
              new Error(
                "The wallet is still waiting. Open the extension to finish or cancel its pending connection request, then try again here.",
              ),
            ),
          timeoutMs,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export function walletConnectionError(error: unknown) {
  const code = (error as { code?: number })?.code;
  if (code === 4001)
    return "Connection cancelled. You can still browse without connecting.";
  if (code === -32002)
    return "A connection request is already open. Unlock your wallet and finish or cancel that request first.";
  if (code === 4100)
    return "This site is not authorized for that account. Choose the account in your wallet and reconnect.";
  return error instanceof Error
    ? error.message
    : "Couldn’t connect. Unlock your Ethereum wallet and try again.";
}
