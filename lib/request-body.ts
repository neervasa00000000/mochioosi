// Bound the stream even when the request has no Content-Length.
export async function walletBody(request: Request, limit: number) {
  const origin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  // Next can normalize a loopback address to localhost in request.url.
  const url = new URL(request.url);
  const host = request.headers.get("host") ?? url.host;
  const protocol = process.env.VERCEL === "1" ? "https:" : url.protocol;
  if (
    (origin !== null && origin !== protocol + "//" + host) ||
    (site && site !== "same-origin" && site !== "none")
  )
    return Response.json(
      { error: "Open this action from the wallet app." },
      { status: 403 },
    );
  if (
    request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !==
    "application/json"
  )
    return Response.json({ error: "JSON required." }, { status: 415 });
  const oversized = () =>
    Response.json({ error: "Request too large." }, { status: 413 });
  if (Number(request.headers.get("content-length")) > limit) return oversized();
  try {
    const reader = request.body?.getReader();
    if (!reader) throw new Error();
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let size = 0,
      body = "";
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        void reader.cancel().catch(() => {});
        return oversized();
      }
      body += decoder.decode(value, { stream: true });
    }
    const parsed = JSON.parse(body + decoder.decode());
    if (typeof parsed?.address !== "string" || parsed.address.length > 90)
      throw new Error();
    return parsed as {
      address: string;
      itemIds?: string[];
      reviewed?: string[];
      signedTransaction?: string;
    };
  } catch {
    return Response.json({ error: "Invalid wallet request." }, { status: 400 });
  }
}
