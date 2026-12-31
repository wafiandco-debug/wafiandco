import { getStaffContext } from "@/lib/staffAuth";
import { readPhoto } from "@/lib/staffPhotos";
import { supabaseAdmin } from "@/lib/supabase";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getStaffContext();
  if (!ctx || !supabaseAdmin) return new Response(null, { status: 401 });
  const { id } = await params;
  const photo = /^[0-9a-f-]{36}$/i.test(id) ? await readPhoto(supabaseAdmin, id) : null;
  if (!photo) return new Response(null, { status: 404 });
  return new Response(photo, {
    headers: {
      "Content-Type": "image/jpeg",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=86400",
    },
  });
}
