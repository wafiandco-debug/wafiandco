import { NextResponse } from "next/server";
import { createStaffSupabase } from "@/lib/staffAuth";

export async function POST() {
  const supabase = await createStaffSupabase();
  await supabase.auth.signOut();
  return NextResponse.json({ ok: true });
}
