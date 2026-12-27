import { NextResponse } from "next/server";
import { validEthereumAddress, normalizeAddress } from "@/lib/address";
import { admit } from "@/lib/limits";
import { runCheck, publicError } from "@/WL/checker";
import {
  ownershipMessage,
  recoverPersonalSigner,
} from "@/WL/verify";

export const runtime = "nodejs";
export const maxDuration = 60;

function validUsername(value: string) {
  return /^@?[A-Za-z0-9_]{1,15}$/.test(value);
}

function validPost(value: string) {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      (url.hostname === "x.com" ||
        url.hostname === "www.x.com" ||
        url.hostname === "twitter.com" ||
        url.hostname === "www.twitter.com") &&
      /\/status\/\d+/.test(url.pathname)
    );
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  const release = await admit(request);
  if (!release)
    return NextResponse.json(
      { error: "The checker is busy. Please retry in a moment." },
      { status: 429, headers: { "Retry-After": "10" } },
    );
  try {
    const body = (await request.json()) as {
      address?: string;
      xUsername?: string;
      postLink?: string;
      signature?: string;
      issuedAt?: string;
    };
    const raw = String(body.address ?? "").trim();
    if (!validEthereumAddress(raw))
      return NextResponse.json(
        {
          error:
            "Enter a valid public Ethereum address. This checker never asks for a seed phrase or private key.",
        },
        { status: 400 },
      );
    const wallet = normalizeAddress(raw, "ethereum");
    const xUsername = String(body.xUsername ?? "").trim();
    const postLink = String(body.postLink ?? "").trim();
    if (!validUsername(xUsername))
      return NextResponse.json(
        { error: "Enter the X username for the manual proof check." },
        { status: 400 },
      );
    if (!validPost(postLink))
      return NextResponse.json(
        {
          error:
            "Enter a full https://x.com/…/status/… or Twitter post link for the manual check.",
        },
        { status: 400 },
      );

    let ownershipVerified = false;
    if (body.signature || body.issuedAt) {
      const issuedAt = String(body.issuedAt ?? "");
      const signature = String(body.signature ?? "");
      const issued = Date.parse(issuedAt);
      if (!issued || Math.abs(Date.now() - issued) > 15 * 60_000)
        return NextResponse.json(
          { error: "The ownership signature expired. Sign again if you want to prove ownership." },
          { status: 400 },
        );
      const recovered = recoverPersonalSigner(
        ownershipMessage(wallet, issuedAt),
        signature,
      );
      if (recovered !== wallet)
        return NextResponse.json(
          { error: "The signature does not match this public wallet address." },
          { status: 400 },
        );
      ownershipVerified = true;
    }

    const result = await runCheck({
      wallet,
      xUsername: xUsername.replace(/^@/, ""),
      postLink,
      ownershipVerified,
    });
    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    const payload = publicError(error);
    return NextResponse.json(payload, {
      status: 502,
      headers: { "Cache-Control": "no-store" },
    });
  } finally {
    release();
  }
}
