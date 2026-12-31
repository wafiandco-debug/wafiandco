import type { SupabaseClient } from "@supabase/supabase-js";

// Staff profile photos. They are kept in a private storage area and are only
// handed out through /api/staff/photo, to someone who is signed in.

const BUCKET = "staff-photos";
/** The browser shrinks a photo to a small square before it is sent. */
export const PHOTO_MAX_BYTES = 200_000;

export interface Photos {
  /** Photo address by account ID. */
  url: Record<string, string>;
  /** Account ID by staff name, for places that only keep the name. */
  ids: Record<string, string>;
}

export const NO_PHOTOS: Photos = { url: {}, ids: {} };

const fileOf = (userId: string) => `${userId}.jpg`;

export function isJpeg(bytes: Uint8Array): boolean {
  return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

export async function loadPhotos(db: SupabaseClient): Promise<Photos> {
  const [files, people] = await Promise.all([
    db.storage.from(BUCKET).list("", { limit: 1000 }),
    db.from("staff_profiles").select("user_id, full_name"),
  ]);
  const url: Photos["url"] = {};
  for (const f of files.data ?? []) {
    const id = f.name.replace(/\.jpg$/, "");
    if (id !== f.name) url[id] = `/api/staff/photo/${id}?v=${Date.parse(f.updated_at ?? "") || 0}`;
  }
  return { url, ids: Object.fromEntries((people.data ?? []).map((p) => [p.full_name, p.user_id])) };
}

export async function savePhoto(db: SupabaseClient, userId: string, bytes: Uint8Array): Promise<boolean> {
  const upload = () => db.storage.from(BUCKET).upload(fileOf(userId), bytes, { contentType: "image/jpeg", upsert: true, cacheControl: "0" });
  let res = await upload();
  if (res.error) {
    // The first photo ever: make the private storage area, then try again.
    await db.storage.createBucket(BUCKET, { public: false, fileSizeLimit: PHOTO_MAX_BYTES, allowedMimeTypes: ["image/jpeg"] });
    res = await upload();
  }
  if (res.error) console.error("photo upload failed:", res.error.message);
  return !res.error;
}

export async function removePhoto(db: SupabaseClient, userId: string): Promise<boolean> {
  const res = await db.storage.from(BUCKET).remove([fileOf(userId)]);
  return !res.error;
}

export async function readPhoto(db: SupabaseClient, userId: string): Promise<Blob | null> {
  const res = await db.storage.from(BUCKET).download(fileOf(userId));
  return res.data ?? null;
}
