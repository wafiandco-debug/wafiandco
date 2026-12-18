"use client";

export default function StaffLogoutButton() {
  async function logout() {
    await fetch("/api/staff/logout", { method: "POST" });
    window.location.href = "/staff/login";
  }
  return (
    <button
      type="button"
      onClick={logout}
      className="whitespace-nowrap text-sm font-medium text-navy/60 transition-colors hover:text-saffron"
    >
      Sign out
    </button>
  );
}
