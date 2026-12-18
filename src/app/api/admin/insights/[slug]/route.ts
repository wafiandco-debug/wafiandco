import { NextResponse, after } from "next/server";
import { revalidatePath, revalidateTag } from "next/cache";
import { supabaseAdmin } from "@/lib/supabase";
import { sanitizeArticleHtml } from "@/lib/sanitizeArticleHtml";
import { submitToIndexNow } from "@/lib/indexnow";
import { isAdminRequest } from "@/lib/adminAuth";

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  if (!(await isAdminRequest(req))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!supabaseAdmin) {
    return NextResponse.json({ error: "Database isn't configured yet." }, { status: 500 });
  }

  const { slug } = await params;
  const body = await req.json().catch(() => null);
  const {
    title,
    category,
    excerpt,
    content,
    date,
    author_name,
    author_position,
    author_photo_url,
  } = body ?? {};

  if (!title || !category || !excerpt || !content || !date) {
    return NextResponse.json({ error: "All fields are required." }, { status: 400 });
  }

  const { error } = await supabaseAdmin
    .from("insights")
    .update({
      title,
      category,
      excerpt,
      content: sanitizeArticleHtml(content),
      date,
      author_name: author_name || null,
      author_position: author_position || null,
      author_photo_url: author_photo_url || null,
    })
    .eq("slug", slug);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  revalidatePath(`/insights/${slug}`);
  revalidateTag("insights", { expire: 0 });
  revalidatePath("/insights");
  revalidatePath("/sitemap.xml");
  revalidatePath("/feed.xml");

  after(() => submitToIndexNow([`/insights/${slug}`, "/insights"]));

  return NextResponse.json({ ok: true });
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  if (!(await isAdminRequest(req))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!supabaseAdmin) {
    return NextResponse.json({ error: "Database isn't configured yet." }, { status: 500 });
  }

  const { slug } = await params;
  const { error } = await supabaseAdmin.from("insights").delete().eq("slug", slug);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  revalidatePath(`/insights/${slug}`);
  revalidateTag("insights", { expire: 0 });
  revalidatePath("/insights");
  revalidatePath("/sitemap.xml");
  revalidatePath("/feed.xml");

  // Removed articles are submitted too, so engines drop the dead URL sooner.
  after(() => submitToIndexNow([`/insights/${slug}`, "/insights"]));

  return NextResponse.json({ ok: true });
}
