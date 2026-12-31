"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { INPUT } from "@/components/staff/ui";
import type { Client } from "@/lib/tasks/clientRules";
import { call } from "./api";

export type ClientChoice = { code: string | null; name: string };

// The client of a task, chosen from the client list. The list opens on click and
// narrows as part of a name or Client ID is typed.
export default function ClientPicker({
  value,
  onChange,
  keep,
  none,
  label = "Client",
  source = "/api/staff/clients?",
}: {
  value: ClientChoice;
  onChange: (v: ClientChoice) => void;
  /** A name already on the task that isn't in the list, which may stay as it is. */
  keep?: string;
  /** Offers "None" as a choice, held as an empty code. */
  none?: boolean;
  label?: string;
  /** Where the names come from; the search term is added to it. */
  source?: string;
}) {
  const [matches, setMatches] = useState<Client[]>([]);
  const [total, setTotal] = useState(0);
  const [loaded, setLoaded] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const latest = useRef(0);

  // Once a client is picked, reopening shows the whole list again.
  const term = value.code !== null ? "" : value.name.trim();
  const accepted = Boolean(value.code) || (none && value.code === "") || Boolean(keep && value.name === keep);
  const options: Pick<Client, "code" | "name" | "constitution">[] = none
    ? [{ code: "", name: "None", constitution: "" }, ...matches]
    : matches;

  useEffect(() => {
    // Stops the form being saved until a client has been picked.
    input.current?.setCustomValidity(accepted ? "" : none ? "Choose None or a name from the list." : "Choose a client from the list.");
  }, [accepted, none]);

  useEffect(() => {
    if (!open) return;
    const ticket = ++latest.current;
    const timer = setTimeout(
      async () => {
        try {
          const data = await call<{ clients: Client[]; total: number }>(`${source}q=${encodeURIComponent(term)}`);
          if (ticket !== latest.current) return;
          setMatches(data.clients);
          setTotal(data.total);
          setLoaded(term);
          // Typing picks out the first match, or None when nothing matches.
          setActive(!term ? -1 : none ? (data.clients.length ? 1 : 0) : data.clients.length ? 0 : -1);
          setError("");
        } catch (err) {
          if (ticket === latest.current) setError((err as Error).message);
        }
      },
      term ? 250 : 0
    );
    return () => clearTimeout(timer);
  }, [term, open, none, source]);

  function pick(c: { code: string; name: string }) {
    onChange({ code: c.code, name: c.name });
    setOpen(false);
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === "Escape") return setOpen(false);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) return setOpen(true);
      const next = Math.max(0, Math.min(options.length - 1, active + (e.key === "ArrowDown" ? 1 : -1)));
      setActive(next);
      list.current?.children[next]?.scrollIntoView({ block: "nearest" });
    }
    if (e.key === "Enter" && open) {
      // Picks from the list instead of saving the form.
      e.preventDefault();
      if (options[active]) pick(options[active]);
    }
  }

  return (
    <div className="relative text-sm font-medium text-navy">
      <label>
        {label}
        <input
          ref={input}
          required
          maxLength={200}
          value={value.name}
          autoComplete="off"
          role="combobox"
          aria-expanded={open}
          aria-controls="client-options"
          placeholder={none ? "None, or choose from the list" : "Choose a client"}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onKeyDown}
          onChange={(e) => {
            setOpen(true);
            onChange({ code: null, name: e.target.value });
          }}
          className={INPUT}
        />
      </label>
      {open && (
        <div
          // Keeps the input focused while the list is clicked or scrolled.
          onMouseDown={(e) => e.preventDefault()}
          className="absolute left-0 right-0 top-full z-20 mt-1 overflow-hidden rounded-lg border border-navy/15 bg-white shadow-lg"
        >
          <ul ref={list} id="client-options" role="listbox" className="staff-appear max-h-64 overflow-y-auto">
            {options.map((c, i) => (
              <li key={c.code || "none"} role="option" aria-selected={c.code === value.code}>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => pick(c)}
                  className={`block w-full px-3 py-2 text-left font-normal hover:bg-navy/5 ${i === active || c.code === value.code ? "bg-navy/5" : ""}`}
                >
                  <span className="block break-words">{c.name}</span>
                  <span className="block text-xs text-navy/50">
                    {[c.code, c.constitution].filter(Boolean).join(" · ")}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <p className="border-t border-navy/10 px-3 py-2 text-xs font-normal text-navy/50">
            {error ||
              (loaded === null
                ? "Loading clients…"
                : total === 0
                  ? term
                    ? none
                      ? "Not in the list. Choose None, or ask a Manager to add the client."
                      : "No client matches. Add new clients on the Clients page."
                    : "No clients yet. Add them on the Clients page."
                  : total > matches.length
                    ? `Showing ${matches.length} of ${total}. Type a name or Client ID to find others.`
                    : `${total} client${total === 1 ? "" : "s"}`)}
          </p>
        </div>
      )}
      <p className="mt-1 text-xs font-normal text-navy/50">
        {value.code ? `Client ID: ${value.code}` : none && value.code === null && value.name && !open ? "Not in the list: choose None or a client." : ""}
      </p>
    </div>
  );
}
