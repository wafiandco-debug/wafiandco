import { NextResponse } from "next/server";
import { notifyRepeats } from "@/lib/push/server";
import { supabaseAdmin } from "@/lib/supabase";
import { generateRepeats } from "@/lib/tasks/server";

export const dynamic = "force-dynamic";

// A first-of-the-month run can have many repeating tasks to make.
export const maxDuration = 60;

// Run once each morning by the timer in vercel.json, so repeating tasks appear
// on their day even if nobody has opened the task list.
//
// It is safe for anyone to call: it only makes copies that are already due,
// never twice, and replies with nothing but "ok". If a CRON_SECRET is set in
// Vercel, only the timer is accepted.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!supabaseAdmin) return NextResponse.json({ error: "Not set up" }, { status: 503 });
  try {
    await notifyRepeats(supabaseAdmin, await generateRepeats(supabaseAdmin));
  } catch (err) {
    console.error("repeating tasks run failed:", err);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
