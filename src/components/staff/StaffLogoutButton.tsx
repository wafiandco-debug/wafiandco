"use client";

import { turnOff } from "@/components/staff/notifications/push";

export default function StaffLogoutButton({ className }: { className: string }) {
  async function logout() {
    // A signed-out device shouldn't keep receiving this person's notifications.
    await turnOff().catch(() => {});
    await fetch("/api/staff/logout", { method: "POST" });
    window.location.href = "/staff/login";
  }
  return (
    <button
      type="button"
      onClick={logout}
      className={className}
    >
      Sign out
    </button>
  );
}
