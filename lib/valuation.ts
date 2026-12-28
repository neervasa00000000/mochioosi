// A quoted holding can exceed the liquidity available in its reference pool.
export function liquidValue(
  balance: number,
  price: number,
  liquidityUsd: number,
) {
  const value = balance * price;
  return Number.isFinite(value) &&
    value >= 0 &&
    Number.isFinite(liquidityUsd) &&
    liquidityUsd >= 10000 &&
    value <= liquidityUsd
    ? value
    : null;
}
