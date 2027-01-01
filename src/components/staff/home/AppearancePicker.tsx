"use client";

import { useState } from "react";
import { CARD } from "@/components/staff/ui";
import { ACCENTS, WALLS } from "@/lib/home/appearance";

function apply(key: "accent" | "wall", value: string, isDefault: boolean) {
  const root = document.querySelector<HTMLElement>(".staff");
  if (!root) return;
  if (isDefault) delete root.dataset[key];
  else root.dataset[key] = value;
  document.cookie = `staff_${key}=${value}; path=/; max-age=31536000; samesite=lax`;
}

export default function AppearancePicker({ accent, wall }: { accent: string; wall: string }) {
  const [colour, setColour] = useState(accent);
  const [paper, setPaper] = useState(wall);

  return (
    <section className={`${CARD} mt-4`}>
      <h2 className="font-serif text-lg text-navy">Your colour</h2>
      <p className="mt-1 text-xs text-navy/60">Only you see this, on this device.</p>

      <div role="group" aria-label="Accent colour" className="mt-4 grid grid-cols-6 gap-2 sm:flex sm:gap-3">
        {ACCENTS.map((a, i) => (
          <button
            key={a.id}
            type="button"
            aria-pressed={colour === a.id}
            aria-label={a.label}
            title={a.label}
            onClick={() => {
              setColour(a.id);
              apply("accent", a.id, i === 0);
            }}
            className={`aspect-square w-full max-w-[2.5rem] rounded-full border-2 sm:w-10 ${colour === a.id ? "border-navy" : "border-transparent"}`}
            style={{ background: `linear-gradient(135deg, ${a.from}, ${a.to})` }}
          />
        ))}
      </div>

      <div role="group" aria-label="Wallpaper" className="mt-4 grid grid-cols-4 gap-2 sm:flex">
        {WALLS.map((w, i) => (
          <button
            key={w.id}
            type="button"
            aria-pressed={paper === w.id}
            onClick={() => {
              setPaper(w.id);
              apply("wall", w.id, i === 0);
            }}
            className={`rounded-full border px-1 py-2 text-sm font-medium sm:px-4 ${
              paper === w.id ? "border-saffron bg-saffron/15 text-navy" : "border-navy/20 bg-white text-navy/70 hover:border-saffron"
            }`}
          >
            {w.label}
          </button>
        ))}
      </div>
    </section>
  );
}
