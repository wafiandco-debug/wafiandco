"use client";

// Light or dark, remembered on this device. A cookie rather than browser
// storage, so the page arrives already in the chosen colours.
export default function ThemeToggle() {
  function toggle() {
    const root = document.querySelector<HTMLElement>(".staff");
    if (!root) return;
    const dark = root.dataset.theme !== "dark";
    if (dark) root.dataset.theme = "dark";
    else delete root.dataset.theme;
    document.cookie = `staff_theme=${dark ? "dark" : "light"}; path=/; max-age=31536000; samesite=lax`;
  }

  const icon = { "aria-hidden": true, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" } as const;

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label="Switch between light and dark"
      title="Light or dark"
      className="staff-btn-quiet flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-navy/15 text-navy hover:border-saffron hover:text-saffron"
    >
      <svg {...icon} className="theme-moon h-4 w-4">
        <path d="M20 14.500A8 8 0 0 1 9.500 4a8 8 0 1 0 10.500 10.500z" />
      </svg>
      <svg {...icon} className="theme-sun h-4 w-4">
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4 12H2M22 12h-2M5 5l1.500 1.500M17.500 17.500L19 19M19 5l-1.500 1.500M6.500 17.500L5 19" />
      </svg>
    </button>
  );
}
