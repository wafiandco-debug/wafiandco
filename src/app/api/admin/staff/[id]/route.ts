import { NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/adminAuth";
import { setStaffRole } from "@/lib/staffAccounts";
import { generateTempPassword } from "@/lib/staffAuth";
import { supabaseAdmin } from "@/lib/supabase";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Admin actions on one staff account: update details, deactivate, reactivate,
// or issue a new temporary password.
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isAdminRequest(req)) || !supabaseAdmin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Invalid account." }, { status: 400 });

  const { data: existing } = await supabaseAdmin
    .from("staff_profiles")
    .select("user_id")
    .eq("user_id", id)
    .maybeSingle();
  if (!existing) return NextResponse.json({ error: "Account not found." }, { status: 404 });

  const body = await req.json().catch(() => null);
  const action = (body?.action ?? "").toString();

  if (action === "set-role") {
    const result = await setStaffRole(id, body?.role);
    return NextResponse.json(result.body, { status: result.status });
  }

  if (action === "deactivate") {
    // A ban blocks new sign-ins and token refreshes; "active" blocks the
    // portal pages straight away.
    const { error } = await supabaseAdmin.auth.admin.updateUserById(id, { ban_duration: "876000h" });
    if (error) return NextResponse.json({ error: "Could not deactivate." }, { status: 500 });
    await supabaseAdmin.from("staff_profiles").update({ active: false }).eq("user_id", id);
    return NextResponse.json({ ok: true });
  }

  if (action === "reactivate") {
    const { error } = await supabaseAdmin.auth.admin.updateUserById(id, { ban_duration: "none" });
    if (error) return NextResponse.json({ error: "Could not reactivate." }, { status: 500 });
    await supabaseAdmin.from("staff_profiles").update({ active: true }).eq("user_id", id);
    return NextResponse.json({ ok: true });
  }

  if (action === "reset-password") {
    const tempPassword = generateTempPassword();
    const { error } = await supabaseAdmin.auth.admin.updateUserById(id, {
      password: tempPassword,
      app_metadata: { must_change_password: true },
    });
    if (error) return NextResponse.json({ error: "Could not reset the password." }, { status: 500 });
    return NextResponse.json({ ok: true, tempPassword });
  }

  if (action === "update") {
    const fullName = (body?.fullName ?? "").toString().trim();
    const designation = (body?.designation ?? "").toString().trim();
    if (!fullName) return NextResponse.json({ error: "Name is required." }, { status: 400 });
    const { error } = await supabaseAdmin
      .from("staff_profiles")
      .update({ full_name: fullName, designation })
      .eq("user_id", id);
    if (error) return NextResponse.json({ error: "Could not save." }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Unknown action." }, { status: 400 });
}
