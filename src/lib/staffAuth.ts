import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { supabaseAdmin } from "@/lib/supabase";
import { toRole, type Role } from "@/lib/tasks/rules";

// Staff sign-in uses Supabase Auth (one account per person, created by the
// admin). The session lives in httpOnly cookies that only the server reads,
// so page scripts can never get hold of it.

export const staffCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
};

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

// Supabase client bound to the current request's cookies, for route handlers
// and server components.
export async function createStaffSupabase() {
  if (!url || !anonKey) throw new Error("Supabase is not configured.");
  const cookieStore = await cookies();
  return createServerClient(url, anonKey, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list) {
            cookieStore.set(name, value, { ...options, ...staffCookieOptions });
          }
        } catch {
          // Called from a server component, where cookies are read-only.
          // The proxy refreshes the session on every request, so this is safe.
        }
      },
    },
  });
}

export type StaffProfile = {
  user_id: string;
  full_name: string;
  designation: string;
  email: string;
  phone: string | null;
  joined_on: string | null;
  active: boolean;
  /** Absent until the task-manager SQL has been run. */
  role?: string;
};

export type StaffContext = {
  userId: string;
  email: string;
  profile: StaffProfile;
  role: Role;
};

// Returns the signed-in staff member and their profile, or null when there is
// no valid session, no profile, or the account has been deactivated. Always
// re-checks with Supabase (getUser), never trusts the cookie alone.
export async function getStaffContext(): Promise<StaffContext | null> {
  if (!supabaseAdmin) return null;
  const supabase = await createStaffSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: profile } = await supabaseAdmin
    .from("staff_profiles")
    // "*" so sign-in keeps working before the role column has been added.
    .select("*")
    .eq("user_id", user.id)
    .maybeSingle();

  if (!profile || !profile.active) return null;
  return { userId: user.id, email: user.email ?? profile.email, profile, role: toRole(profile.role) };
}

// Records that a staff member did something. Deliberately stores no file
// names, client names or invoice data: only who, what kind of event, which
// tool, and when.
export async function logStaffActivity(userId: string, event: string, tool?: string) {
  if (!supabaseAdmin) return;
  await supabaseAdmin
    .from("staff_activity")
    .insert({ user_id: userId, event, tool: tool ?? null })
    .then(
      () => undefined,
      () => undefined
    );
}

export function validateNewPassword(password: string, email: string): string | null {
  if (password.length < 10) return "Use at least 10 characters.";
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return "Include at least one letter and one number.";
  }
  if (password.toLowerCase().includes(email.split("@")[0].toLowerCase()) && email.split("@")[0].length >= 4) {
    return "Don't include your email name in the password.";
  }
  return null;
}

// Generates a temporary password for a new or reset account. Shown once to
// the admin, and the staff member must change it at first sign-in.
export function generateTempPassword(): string {
  const letters = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ";
  const digits = "23456789";
  const all = letters + digits;
  const bytes = new Uint8Array(14);
  crypto.getRandomValues(bytes);
  const chars = Array.from(bytes, (b) => all[b % all.length]);
  // Guarantee at least one digit and one letter.
  chars[0] = letters[bytes[0] % letters.length];
  chars[1] = digits[bytes[1] % digits.length];
  return chars.join("");
}
