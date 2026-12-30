import { generateTempPassword } from "@/lib/staffAuth";
import { supabaseAdmin } from "@/lib/supabase";
import { ROLES, toRole, type Role } from "@/lib/tasks/rules";

// Account actions shared by the admin panel and the Super Admin's Team page.
// Each route checks who is asking before calling these.

export type AccountResult = { status: number; body: Record<string, unknown> };
const fail = (status: number, error: string): AccountResult => ({ status, body: { error } });
const NEEDS_SQL = "Run supabase/task-manager.sql in Supabase before setting roles.";

export async function listStaffAccounts(): Promise<AccountResult> {
  if (!supabaseAdmin) return fail(500, "Not configured.");
  const { data, error } = await supabaseAdmin
    .from("staff_profiles")
    .select("*")
    .order("created_at", { ascending: true });
  if (error) return fail(500, error.message);
  return {
    status: 200,
    body: { staff: data.map((s) => ({ ...s, role: toRole(s.role) })) },
  };
}

// Creates a staff account with a one-time temporary password. The password is
// returned once so it can be passed on; the staff member must replace it at
// first sign-in.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function createStaffAccount(body: any): Promise<AccountResult> {
  if (!supabaseAdmin) return fail(500, "Not configured.");
  const fullName = (body?.fullName ?? "").toString().trim();
  const email = (body?.email ?? "").toString().trim().toLowerCase();
  const designation = (body?.designation ?? "").toString().trim();
  const phone = (body?.phone ?? "").toString().trim();
  const joinedOn = (body?.joinedOn ?? "").toString().trim();
  const role = toRole(body?.role);

  if (!fullName || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return fail(400, "Enter the name and a valid email.");
  }
  if (joinedOn && !/^\d{4}-\d{2}-\d{2}$/.test(joinedOn)) {
    return fail(400, "Joining date must be a valid date.");
  }

  const tempPassword = generateTempPassword();
  const { data: created, error: createError } = await supabaseAdmin.auth.admin.createUser({
    email,
    password: tempPassword,
    email_confirm: true,
    app_metadata: { must_change_password: true },
  });
  if (createError || !created.user) {
    return fail(
      400,
      /already|registered|exists/i.test(createError?.message ?? "")
        ? "An account with this email already exists."
        : "Could not create the account."
    );
  }

  const { error } = await supabaseAdmin.from("staff_profiles").insert({
    user_id: created.user.id,
    full_name: fullName,
    designation,
    email,
    phone: phone || null,
    joined_on: joinedOn || null,
    // Left out for Office Staff so accounts can be made before the task SQL is run.
    ...(role === "staff" ? {} : { role }),
  });
  if (error) {
    await supabaseAdmin.auth.admin.deleteUser(created.user.id);
    return fail(
      500,
      role === "staff" ? "Could not save the profile. Has the staff-portal SQL been run in Supabase?" : NEEDS_SQL
    );
  }

  return { status: 200, body: { ok: true, userId: created.user.id, tempPassword } };
}

export async function setStaffRole(id: string, role: unknown): Promise<AccountResult> {
  if (!supabaseAdmin) return fail(500, "Not configured.");
  if (!ROLES.includes(role as Role)) return fail(400, "Choose a role.");
  const { data, error } = await supabaseAdmin
    .from("staff_profiles")
    .update({ role })
    .eq("user_id", id)
    .select("user_id");
  if (error) return fail(500, NEEDS_SQL);
  if (!data.length) return fail(404, "Account not found.");
  return { status: 200, body: { ok: true } };
}
