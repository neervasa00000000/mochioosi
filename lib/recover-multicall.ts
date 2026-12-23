const AGGREGATE3 = "82ad56cb";

function strip(value: string) {
  return value.toLowerCase().replace(/^0x/, "");
}

function pad32(value: string) {
  return strip(value).padStart(64, "0");
}

function encodeBytes(data: string) {
  const raw = strip(data);
  if (raw.length % 2) throw new Error("Call data must be whole bytes.");
  const padded = raw.padEnd(Math.ceil(raw.length / 64) * 64, "0");
  return pad32((raw.length / 2).toString(16)) + padded;
}

export function encodeAggregate3(calls: { to: string; data: string }[]) {
  const tuples = calls.map((call) => {
    if (!/^[0-9a-f]{40}$/.test(strip(call.to)))
      throw new Error("Multicall target is invalid.");
    return pad32(call.to) + pad32("1") + pad32("60") + encodeBytes(call.data);
  });
  let offsets = "";
  let body = "";
  let cursor = calls.length * 32;
  for (const tuple of tuples) {
    offsets += pad32(cursor.toString(16));
    body += tuple;
    cursor += tuple.length / 2;
  }
  return (
    "0x" +
    AGGREGATE3 +
    pad32("20") +
    pad32(calls.length.toString(16)) +
    offsets +
    body
  );
}

export function decodeAggregate3(raw: string) {
  const hex = strip(raw);
  if (hex.length < 128) throw new Error("Multicall response is incomplete.");
  const length = Number.parseInt(hex.slice(64, 128), 16);
  const results: { success: boolean; data: string }[] = [];
  for (let index = 0; index < length; index++) {
    const offset = Number.parseInt(hex.slice(128 + index * 64, 192 + index * 64), 16);
    const start = 128 + offset * 2;
    const success = Number.parseInt(hex.slice(start, start + 64), 16) === 1;
    const bytesOffset = Number.parseInt(hex.slice(start + 64, start + 128), 16);
    const bytesStart = start + bytesOffset * 2;
    const size = Number.parseInt(hex.slice(bytesStart, bytesStart + 64), 16);
    const data = hex.slice(bytesStart + 64, bytesStart + 64 + size * 2);
    results.push({ success, data: "0x" + data });
  }
  return results;
}
