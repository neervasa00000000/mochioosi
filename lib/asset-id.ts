export const NATIVE_SOL = "SOL";
export const WRAPPED_SOL = "So11111111111111111111111111111111111111112";
// Migrate existing saved transfer records whose native SOL used the wrapped mint.
export function solanaAssetId(mint: string, symbol: string) {
  return mint === WRAPPED_SOL && symbol === "SOL" ? NATIVE_SOL : mint;
}
