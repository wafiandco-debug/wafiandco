import { NextResponse } from "next/server";
import { createStaffAccount, listStaffAccounts } from "@/lib/staffAccounts";
import { getStaffContext } from "@/lib/staffAuth";
import { isSuper } from "@/lib/tasks/rules";

// The Super Admin's view of the team: add people and set their roles.
// Deactivating and password resets stay in the admin panel.
async function superAdmin() {
  const ctx = await getStaffContext();
  return ctx && isSuper(ctx.role) ? ctx : null;
}
const denied = () => NextResponse.json({ error: "Only a Super Admin can do that." }, { status: 403 });

export async function GET() {
  if (!(await superAdmin())) return denied();
  const { status, body } = await listStaffAccounts();
  return NextResponse.json(body, { status });
}

export async function POST(req: Request) {
  if (!(await superAdmin())) return denied();
  const { status, body } = await createStaffAccount(await req.json().catch(() => null));
  return NextResponse.json(body, { status });
}
