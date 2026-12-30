"use client";

import { useEffect, useRef, useState } from "react";
import { INPUT } from "@/components/staff/ui";
import type { Client } from "@/lib/tasks/clientRules";
import { call } from "./api";

export type ClientChoice = { code: string | null; name: string };

// Type part of a name or Client ID and pick from the list. A name that isn't in
// the list can still be kept as typed.
export default function ClientPicker({
  value,
  onChange,
}: {
  value: ClientChoice;
  onChange: (v: ClientChoice) => void;
}) {
  const [matches, setMatches] = useState<Client[]>([]);
  const [open, setOpen] = useState(false);
  const [available, setAvailable] = useState(true);
  const latest = useRef(0);

  useEffect(() => {
    const term = value.name.trim();
    if (!open || value.code || term.length < 2 || !available) return;
    const ticket = ++latest.current;
    const timer = setTimeout(async () => {
      try {
        const { clients } = await call<{ clients: Client[] }>(`/api/staff/clients?q=${encodeURIComponent(term)}`);
        if (ticket === latest.current) setMatches(clients.slice(0, 8));
      } catch {
        // No client list yet: the box simply takes typed names.
        setAvailable(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [value.name, value.code, open, available]);

  const showing = open && !value.code && value.name.trim().length >= 2 && matches.length > 0;

  return (
    <div className="relative text-sm font-medium text-navy">
      <label>
        Client (optional)
        <input
          maxLength={200}
          value={value.name}
          autoComplete="off"
          placeholder="Type a name or Client ID"
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onChange={(e) => {
            setOpen(true);
            onChange({ code: null, name: e.target.value });
          }}
          className={INPUT}
        />
      </label>
      {showing && (
        <ul className="absolute left-0 right-0 top-full z-20 mt-1 max-h-64 overflow-y-auto rounded-lg border border-navy/15 bg-white shadow-lg">
          {matches.map((c) => (
            <li key={c.code}>
              <button
                type="button"
                // Keeps the input focused, so the list isn't closed before the click lands.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onChange({ code: c.code, name: c.name });
                  setOpen(false);
                }}
                className="block w-full px-3 py-2 text-left font-normal hover:bg-navy/5"
              >
                <span className="block break-words">{c.name}</span>
                <span className="block text-xs text-navy/50">
                  {[c.code, c.constitution].filter(Boolean).join(" · ")}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-1 text-xs font-normal text-navy/50">
        {value.code ? `From the client list: ${value.code}` : value.name.trim() && available ? "Not picked from the client list" : ""}
      </p>
    </div>
  );
}
