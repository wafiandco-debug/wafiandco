import { NextResponse } from "next/server";
import { createStaffSupabase, validateNewPassword } from "@/lib/staffAuth";
import { supabaseAdmin } from "@/lib/supabase";

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const currentPassword = (body?.currentPassword ?? "").toString();
  const newPassword = (body?.newPassword ?? "").toString();

  const supabase = await createStaffSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !user.email || !supabaseAdmin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!currentPassword) {
    return NextResponse.json({ error: "Enter your current password." }, { status: 400 });
  }
  if (newPassword === currentPassword) {
    return NextResponse.json(
      { error: "Choose a password different from the current one." },
      { status: 400 }
    );
  }
  const problem = validateNewPassword(newPassword, user.email);
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });

  // Confirm the current password first, so a session left open on a shared
  // computer can't be used to take over the account.
  const { error: verifyError } = await supabase.auth.signInWithPassword({
    email: user.email,
    password: currentPassword,
  });
  if (verifyError) {
    return NextResponse.json({ error: "Current password is incorrect." }, { status: 400 });
  }

  const { error: updateError } = await supabaseAdmin.auth.admin.updateUserById(user.id, {
    password: newPassword,
    app_metadata: { ...user.app_metadata, must_change_password: false },
  });
  if (updateError) {
    return NextResponse.json({ error: "Could not update the password. Try again." }, { status: 500 });
  }

  // Changing the password ends the old session, so sign in again with the new
  // one. The staff member lands on the dashboard without having to log in twice.
  const { error: reloginError } = await supabase.auth.signInWithPassword({
    email: user.email,
    password: newPassword,
  });
  if (reloginError) {
    return NextResponse.json({ ok: true, signInAgain: true });
  }

  return NextResponse.json({ ok: true });
}
