import type { Metadata } from "next";
import { getStaffContext } from "@/lib/staffAuth";
import { CARD } from "@/components/staff/ui";
import Avatar from "@/components/staff/Avatar";
import PhotoForm from "@/components/staff/PhotoForm";
import { loadPhotos, NO_PHOTOS } from "@/lib/staffPhotos";
import { supabaseAdmin } from "@/lib/supabase";
import NotificationSetting from "@/components/staff/notifications/NotificationSetting";
import ProfileForm from "@/components/staff/ProfileForm";

export const metadata: Metadata = { title: "Profile" };

export default async function StaffProfilePage() {
  const ctx = await getStaffContext();
  if (!ctx) return null;
  const { profile } = ctx;
  const photos = supabaseAdmin ? await loadPhotos(supabaseAdmin).catch(() => NO_PHOTOS) : NO_PHOTOS;

  return (
    <div className="max-w-xl">
      <h1 className="font-serif text-2xl text-navy">Your profile</h1>
      <div className={`${CARD} mt-6`}>
        <div className="flex items-center gap-4">
          <Avatar id={ctx.userId} name={profile.full_name} className="h-20 w-20 text-2xl" />
          <div>
            <p className="font-serif text-lg text-navy">{profile.full_name}</p>
            <p className="text-sm text-navy/60">{profile.designation || "Staff"}</p>
          </div>
        </div>
        <PhotoForm hasPhoto={Boolean(photos.url[ctx.userId])} />
        <p className="mt-5 text-xs text-navy/50">
          Your name, designation and email are set by the admin. You can update your phone number.
        </p>
        <ProfileForm email={ctx.email} initialPhone={profile.phone ?? ""} />
      </div>
      <NotificationSetting className="mt-4" />
    </div>
  );
}
