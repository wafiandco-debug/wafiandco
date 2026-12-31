// Shared class names for the staff area, matching the admin panel's look.
export const BTN =
  "staff-btn rounded-full bg-gradient-brand bg-[length:200%_200%] bg-left px-6 py-2.5 text-sm font-semibold text-navy shadow-sm transition-[background-position] duration-300 hover:bg-right disabled:cursor-not-allowed disabled:opacity-60";

export const BTN_QUIET =
  "staff-btn-quiet rounded-full border border-navy/20 bg-white px-4 py-2 text-sm font-medium text-navy transition-colors hover:border-saffron hover:text-saffron disabled:cursor-not-allowed disabled:opacity-60";

export const INPUT =
  "mt-1.5 w-full rounded-lg border border-navy/20 bg-white px-4 py-2.5 text-navy outline-none transition-shadow focus:border-saffron focus:ring-2 focus:ring-saffron/20";

export const CARD = "staff-card rounded-2xl border border-navy/10 bg-white p-6 shadow-sm";

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0][0];
  const last = parts.length > 1 ? parts[parts.length - 1][0] : "";
  return (first + last).toUpperCase();
}
