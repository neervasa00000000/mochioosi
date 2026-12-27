import { isAdmin, adminConfigured } from "@/WL/auth";
import { listApplicants } from "@/WL/store";

export const runtime = "nodejs";

function csvCell(value: string | number | null) {
  const text = value === null || value === undefined ? "" : String(value);
  if (/[",\n]/.test(text)) return '"' + text.replace(/"/g, '""') + '"';
  return text;
}

export async function GET(request: Request) {
  if (!adminConfigured() || !isAdmin(request))
    return Response.json({ error: "Admin password required." }, { status: 401 });
  const rows = await listApplicants();
  const header = [
    "wallet",
    "X username",
    "post link",
    "result",
    "wallet age",
    "balance",
    "median hold",
    "fast flips",
    "linked warning",
    "date checked",
  ];
  const lines = [
    header.join(","),
    ...rows.map((row) =>
      [
        row.wallet,
        row.xUsername,
        row.postLink,
        row.result,
        row.walletAgeDays,
        row.balanceUsd,
        row.medianHoldDays,
        row.fastFlips,
        row.linkedWarning,
        row.checkedAt,
      ]
        .map(csvCell)
        .join(","),
    ),
  ];
  return new Response(lines.join("\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="wl-applicants.csv"',
      "Cache-Control": "no-store",
    },
  });
}
