import type { Metadata } from "next";
import { getStaffContext } from "@/lib/staffAuth";
import { CARD, initials } from "@/components/staff/ui";
import NotificationSetting from "@/components/staff/notifications/NotificationSetting";
import ProfileForm from "@/components/staff/ProfileForm";

export const metadata: Metadata = { title: "Profile" };

export default async function StaffProfilePage() {
  const ctx = await getStaffContext();
  if (!ctx) return null;
  const { profile } = ctx;

  return (
    <div className="max-w-xl">
      <h1 className="font-serif text-2xl text-navy">Your profile</h1>
      <div className={`${CARD} mt-6`}>
        <div className="flex items-center gap-4">
          <div
            aria-hidden="true"
            className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-navy font-serif text-xl text-white"
          >
            {initials(profile.full_name)}
          </div>
          <div>
            <p className="font-serif text-lg text-navy">{profile.full_name}</p>
            <p className="text-sm text-navy/60">{profile.designation || "Staff"}</p>
          </div>
        </div>
        <p className="mt-5 text-xs text-navy/50">
          Your name, designation and email are set by the admin. You can update your phone number.
        </p>
        <ProfileForm email={ctx.email} initialPhone={profile.phone ?? ""} />
      </div>
      <NotificationSetting className="mt-4" />
    </div>
  );
}
