import { NextResponse } from "next/server";
import { setStaffRole } from "@/lib/staffAccounts";
import { getStaffContext } from "@/lib/staffAuth";
import { isSuper, isUuid } from "@/lib/tasks/rules";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getStaffContext();
  if (!ctx || !isSuper(ctx.role)) {
    return NextResponse.json({ error: "Only a Super Admin can do that." }, { status: 403 });
  }
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: "Invalid account." }, { status: 400 });
  // Stops the last Super Admin locking everyone out by mistake.
  if (id === ctx.userId) {
    return NextResponse.json({ error: "You can't change your own role." }, { status: 400 });
  }
  const body = await req.json().catch(() => null);
  const result = await setStaffRole(id, body?.role);
  return NextResponse.json(result.body, { status: result.status });
}
