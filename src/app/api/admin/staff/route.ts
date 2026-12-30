import { NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/adminAuth";
import { createStaffAccount, listStaffAccounts } from "@/lib/staffAccounts";

export async function GET(req: Request) {
  if (!(await isAdminRequest(req))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { status, body } = await listStaffAccounts();
  return NextResponse.json(body, { status });
}

export async function POST(req: Request) {
  if (!(await isAdminRequest(req))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { status, body } = await createStaffAccount(await req.json().catch(() => null));
  return NextResponse.json(body, { status });
}
