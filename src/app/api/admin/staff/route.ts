import { NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/adminAuth";
import { generateTempPassword } from "@/lib/staffAuth";
import { supabaseAdmin } from "@/lib/supabase";

export async function GET(req: Request) {
  if (!(await isAdminRequest(req)) || !supabaseAdmin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { data, error } = await supabaseAdmin
    .from("staff_profiles")
    .select("user_id, full_name, designation, email, phone, joined_on, active, created_at")
    .order("created_at", { ascending: true });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ staff: data });
}

// Creates a staff account with a one-time temporary password. The password is
// returned once so the admin can pass it on; the staff member must replace it
// at first sign-in.
export async function POST(req: Request) {
  if (!(await isAdminRequest(req)) || !supabaseAdmin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const fullName = (body?.fullName ?? "").toString().trim();
  const email = (body?.email ?? "").toString().trim().toLowerCase();
  const designation = (body?.designation ?? "").toString().trim();
  const phone = (body?.phone ?? "").toString().trim();
  const joinedOn = (body?.joinedOn ?? "").toString().trim();

  if (!fullName || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return NextResponse.json({ error: "Enter the name and a valid email." }, { status: 400 });
  }
  if (joinedOn && !/^\d{4}-\d{2}-\d{2}$/.test(joinedOn)) {
    return NextResponse.json({ error: "Joining date must be a valid date." }, { status: 400 });
  }

  const tempPassword = generateTempPassword();
  const { data: created, error: createError } = await supabaseAdmin.auth.admin.createUser({
    email,
    password: tempPassword,
    email_confirm: true,
    app_metadata: { must_change_password: true },
  });
  if (createError || !created.user) {
    const msg = /already|registered|exists/i.test(createError?.message ?? "")
      ? "An account with this email already exists."
      : "Could not create the account.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }

  const { error: profileError } = await supabaseAdmin.from("staff_profiles").insert({
    user_id: created.user.id,
    full_name: fullName,
    designation,
    email,
    phone: phone || null,
    joined_on: joinedOn || null,
  });
  if (profileError) {
    await supabaseAdmin.auth.admin.deleteUser(created.user.id);
    return NextResponse.json(
      { error: "Could not save the profile. Has the staff-portal SQL been run in Supabase?" },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true, userId: created.user.id, tempPassword });
}
