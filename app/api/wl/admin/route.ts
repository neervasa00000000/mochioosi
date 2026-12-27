import { NextResponse } from "next/server";
import { validEthereumAddress, normalizeAddress } from "@/lib/address";
import {
  adminConfigured,
  adminCookie,
  clearAdminCookie,
  isAdmin,
  passwordMatches,
} from "@/WL/auth";
import {
  getApplicant,
  listApplicants,
  setManualStatus,
  storageLabel,
} from "@/WL/store";

export const runtime = "nodejs";

function secure(request: Request) {
  return new URL(request.url).protocol === "https:";
}

export async function GET(request: Request) {
  if (!adminConfigured())
    return NextResponse.json(
      {
        error:
          "Set CHECKER_ADMIN_PASSWORD in the server environment before opening the admin page.",
      },
      { status: 503 },
    );
  if (!isAdmin(request))
    return NextResponse.json({ error: "Admin password required." }, { status: 401 });
  const query = new URL(request.url).searchParams.get("q")?.trim().toLowerCase() ?? "";
  const rows = (await listApplicants()).filter((row) => {
    if (!query) return true;
    return (
      row.wallet.includes(query) ||
      row.xUsername.toLowerCase().includes(query) ||
      row.clusterId.includes(query)
    );
  });
  return NextResponse.json(
    { storage: storageLabel(), applicants: rows },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  if (!adminConfigured())
    return NextResponse.json(
      {
        error:
          "Set CHECKER_ADMIN_PASSWORD in the server environment before opening the admin page.",
      },
      { status: 503 },
    );
  const body = (await request.json()) as {
    action?: string;
    password?: string;
    wallet?: string;
  };
  if (body.action === "login") {
    if (!passwordMatches(String(body.password ?? "")))
      return NextResponse.json({ error: "Wrong admin password." }, { status: 401 });
    const response = NextResponse.json({ ok: true });
    response.headers.set("Set-Cookie", adminCookie(secure(request)));
    return response;
  }
  if (body.action === "logout") {
    const response = NextResponse.json({ ok: true });
    response.headers.set("Set-Cookie", clearAdminCookie(secure(request)));
    return response;
  }
  if (!isAdmin(request))
    return NextResponse.json({ error: "Admin password required." }, { status: 401 });
  const walletRaw = String(body.wallet ?? "");
  if (!validEthereumAddress(walletRaw))
    return NextResponse.json({ error: "Invalid wallet." }, { status: 400 });
  const wallet = normalizeAddress(walletRaw, "ethereum");
  const current = await getApplicant(wallet);
  if (!current)
    return NextResponse.json({ error: "Applicant not found." }, { status: 404 });
  if (body.action === "approve") {
    if (current.result === "FAIL" && current.manualStatus !== "rejected")
      return NextResponse.json(
        { error: "This wallet failed an on-chain rule and cannot be approved." },
        { status: 400 },
      );
    await setManualStatus(wallet, "approved", "PASS");
    return NextResponse.json({ ok: true });
  }
  if (body.action === "reject") {
    await setManualStatus(wallet, "rejected", "FAIL");
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: "Unknown admin action." }, { status: 400 });
}
