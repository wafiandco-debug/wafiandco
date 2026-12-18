import { NextResponse } from "next/server";
import { createStaffSupabase, logStaffActivity } from "@/lib/staffAuth";
import { supabaseAdmin } from "@/lib/supabase";
import { getClientIp } from "@/lib/requestIp";

const MAX_ATTEMPTS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000;

// Failed attempts are counted per address and per email, in the same table the
// admin login uses (the staff entries carry a "staff:" prefix).
async function lockStatus(identifiers: string[]) {
  if (!supabaseAdmin) return null;
  const { data } = await supabaseAdmin
    .from("admin_login_attempts")
    .select("identifier, failed_count, locked_until")
    .in("identifier", identifiers);
  const now = new Date();
  const locked = (data ?? []).find((r) => r.locked_until && new Date(r.locked_until) > now);
  return { rows: data ?? [], locked };
}

async function recordFailure(identifier: string, current: number) {
  if (!supabaseAdmin) return;
  const next = current + 1;
  const locked = next >= MAX_ATTEMPTS;
  await supabaseAdmin.from("admin_login_attempts").upsert({
    identifier,
    failed_count: locked ? 0 : next,
    locked_until: locked ? new Date(Date.now() + LOCK_DURATION_MS).toISOString() : null,
    last_attempt_at: new Date().toISOString(),
  });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const email = (body?.email ?? "").toString().trim().toLowerCase();
  const password = (body?.password ?? "").toString();
  if (!email || !password) {
    return NextResponse.json({ error: "Enter your email and password." }, { status: 400 });
  }

  const ipId = `staff:${getClientIp(req)}`;
  const emailId = `staff-email:${email}`;
  const status = await lockStatus([ipId, emailId]);
  if (status?.locked) {
    const minutes = Math.ceil(
      (new Date(status.locked.locked_until!).getTime() - Date.now()) / 60000
    );
    return NextResponse.json(
      { error: `Too many failed attempts. Try again in ${minutes} minute(s).` },
      { status: 429 }
    );
  }

  const supabase = await createStaffSupabase();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });

  // The same message for a wrong password, an unknown email and a deactivated
  // account, so the form never reveals which emails have accounts.
  const fail = async () => {
    const count = (id: string) => status?.rows.find((r) => r.identifier === id)?.failed_count ?? 0;
    await recordFailure(ipId, count(ipId));
    await recordFailure(emailId, count(emailId));
    return NextResponse.json({ error: "Incorrect email or password." }, { status: 401 });
  };

  if (error || !data.user) return fail();

  const { data: profile } = supabaseAdmin
    ? await supabaseAdmin
        .from("staff_profiles")
        .select("active")
        .eq("user_id", data.user.id)
        .maybeSingle()
    : { data: null };

  if (!profile || !profile.active) {
    await supabase.auth.signOut();
    return fail();
  }

  if (supabaseAdmin) {
    await supabaseAdmin.from("admin_login_attempts").delete().in("identifier", [ipId, emailId]);
  }
  await logStaffActivity(data.user.id, "login");

  return NextResponse.json({
    ok: true,
    mustChangePassword: Boolean(data.user.app_metadata?.must_change_password),
  });
}
