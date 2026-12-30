import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getStaffContext } from "@/lib/staffAuth";
import { supabaseAdmin } from "@/lib/supabase";
import { TaskError } from "./server";
import type { Me } from "./rules";

// Wraps a staff API handler: signs the person in, reads a JSON body, and turns
// TaskError into a response. Identity and role always come from the session.
export async function asStaff(
  req: Request,
  handler: (db: SupabaseClient, me: Me, body: unknown) => Promise<unknown>
) {
  const ctx = await getStaffContext();
  if (!ctx || !supabaseAdmin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const me: Me = { id: ctx.userId, name: ctx.profile.full_name, role: ctx.role };
  const body = req.method === "GET" ? null : await req.json().catch(() => null);
  try {
    return NextResponse.json(await handler(supabaseAdmin, me, body), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    if (err instanceof TaskError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("task request failed:", err);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
