import { NextResponse } from "next/server";
import { getStaffContext, logStaffActivity } from "@/lib/staffAuth";

// Records that a staff member used a tool. Only a fixed list of tool and event
// names is accepted, so no file name, client name or figure can be stored here.
const TOOLS = new Set(["data-check", "output-reconciliation", "input-reconciliation", "rate-wise-summary"]);
const EVENTS = new Set(["file_checked", "report_downloaded"]);

export async function POST(req: Request) {
  const ctx = await getStaffContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const tool = typeof body?.tool === "string" ? body.tool : "";
  const event = typeof body?.event === "string" ? body.event : "";
  if (!TOOLS.has(tool) || !EVENTS.has(event)) {
    return NextResponse.json({ error: "Not recorded." }, { status: 400 });
  }
  await logStaffActivity(ctx.userId, event, tool);
  return NextResponse.json({ ok: true });
}
