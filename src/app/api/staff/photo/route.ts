import { NextResponse } from "next/server";
import { getStaffContext } from "@/lib/staffAuth";
import { isJpeg, PHOTO_MAX_BYTES, removePhoto, savePhoto } from "@/lib/staffPhotos";
import { supabaseAdmin } from "@/lib/supabase";

// Your own photo only: whose it is always comes from the session.
const refuse = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function POST(req: Request) {
  const ctx = await getStaffContext();
  if (!ctx || !supabaseAdmin) return refuse("Unauthorized", 401);
  if (Number(req.headers.get("content-length") ?? 0) > PHOTO_MAX_BYTES) return refuse("That photo is too large.", 413);
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (bytes.length > PHOTO_MAX_BYTES) return refuse("That photo is too large.", 413);
  if (!isJpeg(bytes)) return refuse("That isn't a photo.", 400);
  if (!(await savePhoto(supabaseAdmin, ctx.userId, bytes))) return refuse("The photo couldn't be saved. Please try again.", 500);
  return NextResponse.json({ ok: true });
}

export async function DELETE() {
  const ctx = await getStaffContext();
  if (!ctx || !supabaseAdmin) return refuse("Unauthorized", 401);
  if (!(await removePhoto(supabaseAdmin, ctx.userId))) return refuse("The photo couldn't be removed. Please try again.", 500);
  return NextResponse.json({ ok: true });
}
