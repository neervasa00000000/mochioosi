export type KnownSpender = {
  address: string;
  name: string;
};

export const PERMIT2 = "0x000000000022d473030f116ddee9f6b43ac78ba3";
export const MULTICALL3 = "0xca11bde05977b3631167028862be2a173976ca11";

export const ERC20_SPENDERS: KnownSpender[] = [
  { address: PERMIT2, name: "Uniswap Permit2" },
  { address: "0x7a250d5630b4cf539739df2c5dacb4c659f2488d", name: "Uniswap V2" },
  { address: "0xe592427a0aece92de3edee1f18e0157c05861564", name: "Uniswap V3" },
  { address: "0x68b3465833fb72a70ecdf485e0e4c7bd8665fc45", name: "Uniswap SwapRouter" },
  { address: "0x3fc91a3afd70395cd496c647d5a6cc9d4b2b7fad", name: "Uniswap Universal Router" },
  { address: "0x66a9893cc07d91d95644aedd05d03f95e1dba8af", name: "Uniswap Universal Router 2" },
  { address: "0xdef1c0ded9bec7f1a1670819833240f027b25eff", name: "0x Exchange" },
  { address: "0x0000000000001ff3684f28c67538d4d072c22734", name: "0x AllowanceHolder" },
  { address: "0x777777777777aec03fd955926dbf81597e66834c", name: "0x Settler" },
  { address: "0x1111111254eeb25477b68fb85ed929f73a960582", name: "1inch V5" },
  { address: "0x111111125421ca6dc452d289314280a0f8842a65", name: "1inch V6" },
  { address: "0xdef171fe48cf0115b1d80b88dc8eab59176fee57", name: "ParaSwap" },
  { address: "0xd9e1ce17f2641f24ae83637ab66a2cca9c378b9f", name: "SushiSwap" },
  { address: "0xc92e8bdf79f0507f65a392b0ab4667716bfe0110", name: "CoW Protocol" },
  { address: "0xba12222222228d8ba445958a75a0704d566bf2c8", name: "Balancer" },
  { address: "0x881d40237659c251811cec9c364ef91dc08d300c", name: "MetaMask Swap" },
];

export const NFT_OPERATORS: KnownSpender[] = [
  { address: "0x1e0049783f008a0085193e00003d00cd54003c71", name: "OpenSea" },
  { address: "0x0000000000000068f116a894984e2db1123eb395", name: "OpenSea Seaport" },
  { address: "0x000000000000ad05ccc4f10045630fb830b95127", name: "Blur" },
  { address: "0x0000000000a39bb272e79075ade125fd351887ac", name: "Blur Blend" },
  { address: "0xf849de01b080adc3a814fabe1e2087475cf2e354", name: "LooksRare" },
];

const NAMES = new Map(
  [...ERC20_SPENDERS, ...NFT_OPERATORS].map((entry) => [
    entry.address,
    entry.name,
  ]),
);

export function spenderName(address: string) {
  return NAMES.get(address.toLowerCase()) ?? "";
}
