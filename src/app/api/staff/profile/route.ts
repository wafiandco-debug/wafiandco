import { NextResponse } from "next/server";
import { getStaffContext } from "@/lib/staffAuth";
import { supabaseAdmin } from "@/lib/supabase";

// Staff can edit only their own phone number. Name and designation are set by
// the admin.
export async function PATCH(req: Request) {
  const ctx = await getStaffContext();
  if (!ctx || !supabaseAdmin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const phone = (body?.phone ?? "").toString().trim();
  if (phone && !/^[0-9+()\-\s]{7,20}$/.test(phone)) {
    return NextResponse.json({ error: "Enter a valid phone number." }, { status: 400 });
  }

  const { error } = await supabaseAdmin
    .from("staff_profiles")
    .update({ phone: phone || null })
    .eq("user_id", ctx.userId);
  if (error) return NextResponse.json({ error: "Could not save." }, { status: 500 });

  return NextResponse.json({ ok: true });
}
