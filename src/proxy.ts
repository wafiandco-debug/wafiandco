import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { ADMIN_COOKIE, getExpectedAdminToken } from "@/lib/adminAuth";

const PUBLIC_ADMIN_PATHS = [
  "/admin/login",
  "/api/admin/login",
  "/api/admin/forgot-password",
];

// Staff pages and APIs that work without a signed-in session.
const PUBLIC_STAFF_PATHS = ["/staff/login", "/api/staff/login"];

// Reachable while the account still has a temporary password.
const CHANGE_PASSWORD_PATHS = [
  "/staff/change-password",
  "/api/staff/change-password",
  "/api/staff/logout",
];

async function handleStaff(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const isApi = pathname.startsWith("/api/staff");

  if (PUBLIC_STAFF_PATHS.includes(pathname)) return NextResponse.next();

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const deny = () =>
    isApi
      ? NextResponse.json({ error: "Unauthorized" }, { status: 401 })
      : NextResponse.redirect(new URL("/staff/login", req.url));
  if (!url || !anonKey) return deny();

  let res = NextResponse.next({ request: req });
  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (list) => {
        for (const { name, value } of list) req.cookies.set(name, value);
        res = NextResponse.next({ request: req });
        for (const { name, value, options } of list) {
          res.cookies.set(name, value, {
            ...options,
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "lax",
            path: "/",
          });
        }
      },
    },
  });

  // getUser() asks Supabase to validate the session, so a revoked or
  // deactivated account is turned away straight away.
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return deny();

  // A new or reset account must pick its own password before anything else.
  // The flag is in app_metadata, which only the server can change.
  if (user.app_metadata?.must_change_password && !CHANGE_PASSWORD_PATHS.includes(pathname)) {
    return isApi
      ? NextResponse.json({ error: "Password change required." }, { status: 403 })
      : NextResponse.redirect(new URL("/staff/change-password", req.url));
  }

  return res;
}

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (pathname.startsWith("/staff") || pathname.startsWith("/api/staff")) {
    return handleStaff(req);
  }

  if (PUBLIC_ADMIN_PATHS.some((p) => pathname === p)) {
    return NextResponse.next();
  }

  const isAdminPage = pathname.startsWith("/admin");
  const isAdminApi = pathname.startsWith("/api/admin");

  if (isAdminPage || isAdminApi) {
    const expected = await getExpectedAdminToken();
    const cookie = req.cookies.get(ADMIN_COOKIE)?.value;

    if (!expected || cookie !== expected) {
      if (isAdminApi) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
      const loginUrl = new URL("/admin/login", req.url);
      return NextResponse.redirect(loginUrl);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*", "/api/admin/:path*", "/staff/:path*", "/api/staff/:path*"],
};
