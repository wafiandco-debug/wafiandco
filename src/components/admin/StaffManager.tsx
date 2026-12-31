"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ROLES, ROLE_LABELS, type Role } from "@/lib/tasks/rules";

type Staff = {
  user_id: string;
  full_name: string;
  designation: string;
  email: string;
  phone: string | null;
  joined_on: string | null;
  active: boolean;
  role: Role;
};

const INPUT =
  "mt-1 w-full rounded-lg border border-navy/20 px-3 py-2 text-sm text-navy outline-none focus:border-saffron focus:ring-2 focus:ring-saffron/20";
const BTN =
  "staff-btn-quiet rounded-full bg-navy px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-saffron disabled:opacity-60";
const SMALL =
  "staff-btn-quiet rounded-full border border-navy/20 px-3 py-1 text-xs font-medium text-navy transition-colors hover:border-saffron hover:text-saffron disabled:opacity-60";

// Used by the admin panel, and by the Super Admin's Team page, which can add
// people and set roles but not deactivate accounts or reset passwords.
export default function StaffManager({
  endpoint = "/api/admin/staff",
  accountActions = true,
  selfId,
}: {
  endpoint?: string;
  accountActions?: boolean;
  selfId?: string;
}) {
  const [staff, setStaff] = useState<Staff[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [issued, setIssued] = useState<{ name: string; password: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [designation, setDesignation] = useState("");
  const [phone, setPhone] = useState("");
  const [joinedOn, setJoinedOn] = useState("");
  const [role, setRole] = useState<Role>("staff");

  const load = useCallback(async () => {
    const res = await fetch(endpoint);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error || "Could not load staff.");
    } else {
      setStaff(data.staff);
      setError("");
    }
    setLoading(false);
  }, [endpoint]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  async function createStaff(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setIssued(null);
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fullName, email, designation, phone, joinedOn, role }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) {
      setError(data.error || "Could not create the account.");
      return;
    }
    setIssued({ name: fullName, password: data.tempPassword });
    setCopied(false);
    setFullName("");
    setEmail("");
    setDesignation("");
    setPhone("");
    setJoinedOn("");
    setRole("staff");
    load();
  }

  async function act(id: string, name: string, action: string, extra?: Record<string, string>) {
    if (action === "deactivate" && !confirm(`Deactivate ${name}? They will be signed out.`)) return;
    if (action === "reset-password" && !confirm(`Issue a new temporary password for ${name}?`)) return;
    setBusy(true);
    setError("");
    const res = await fetch(`${endpoint}/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...extra }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) {
      setError(data.error || "That didn't work.");
      return;
    }
    if (data.tempPassword) {
      setIssued({ name, password: data.tempPassword });
      setCopied(false);
    }
    load();
  }

  return (
    <div>
      <h1 className="font-serif text-2xl text-navy">Staff accounts</h1>
      <p className="mt-1 text-sm text-navy/60">
        Create accounts for staff who use the Staff area. Each person signs in at /staff/login.
      </p>

      {issued && (
        <div className="mt-6 rounded-xl border border-saffron/40 bg-saffron/10 p-4">
          <p className="text-sm font-semibold text-navy">Temporary password for {issued.name}</p>
          <p className="mt-2 flex flex-wrap items-center gap-3">
            <code className="rounded bg-white px-3 py-1.5 font-mono text-base text-navy">
              {issued.password}
            </code>
            <button
              type="button"
              className={SMALL}
              onClick={() => {
                navigator.clipboard.writeText(issued.password);
                setCopied(true);
              }}
            >
              {copied ? "Copied" : "Copy"}
            </button>
          </p>
          <p className="mt-2 text-xs text-navy/60">
            Shown once. Give it to them privately; they must choose their own password when they
            first sign in.
          </p>
        </div>
      )}

      {error && <p className="mt-4 text-sm text-red-600">{error}</p>}

      <form
        onSubmit={createStaff}
        className="staff-card mt-6 grid gap-4 rounded-2xl border border-navy/10 bg-white p-5 sm:grid-cols-2"
      >
        <h2 className="font-serif text-lg text-navy sm:col-span-2">Add a staff member</h2>
        <label className="text-sm font-medium text-navy">
          Full name
          <input required value={fullName} onChange={(e) => setFullName(e.target.value)} className={INPUT} />
        </label>
        <label className="text-sm font-medium text-navy">
          Email
          <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={INPUT} />
        </label>
        <label className="text-sm font-medium text-navy">
          Designation
          <input value={designation} onChange={(e) => setDesignation(e.target.value)} className={INPUT} />
        </label>
        <label className="text-sm font-medium text-navy">
          Phone (optional)
          <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className={INPUT} />
        </label>
        <label className="text-sm font-medium text-navy">
          Date of joining (optional)
          <input type="date" value={joinedOn} onChange={(e) => setJoinedOn(e.target.value)} className={INPUT} />
        </label>
        <label className="text-sm font-medium text-navy">
          Role
          <select value={role} onChange={(e) => setRole(e.target.value as Role)} className={INPUT}>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </select>
        </label>
        <div className="flex items-end">
          <button type="submit" disabled={busy} className={BTN}>
            {busy ? "Working…" : "Create account"}
          </button>
        </div>
      </form>

      <div className="staff-card mt-8 overflow-x-auto rounded-2xl border border-navy/10 bg-white">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="border-b border-navy/10 text-xs uppercase tracking-wider text-navy/50">
            <tr>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Designation</th>
              <th className="px-4 py-3">Email</th>
              <th className="px-4 py-3">Role</th>
              <th className="px-4 py-3">Status</th>
              {accountActions && <th className="px-4 py-3">Actions</th>}
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr>
                <td colSpan={accountActions ? 6 : 5} className="px-4 py-6 text-navy/50">
                  Loading…
                </td>
              </tr>
            )}
            {!loading && staff.length === 0 && (
              <tr>
                <td colSpan={accountActions ? 6 : 5} className="px-4 py-6 text-navy/50">
                  No staff accounts yet.
                </td>
              </tr>
            )}
            {staff.map((s) => (
              <tr key={s.user_id} className="border-b border-navy/5 last:border-0">
                <td className="px-4 py-3 font-medium text-navy">{s.full_name}</td>
                <td className="px-4 py-3 text-navy/70">{s.designation || "—"}</td>
                <td className="px-4 py-3 text-navy/70">{s.email}</td>
                <td className="px-4 py-3">
                  <select
                    aria-label={`Role of ${s.full_name}`}
                    value={s.role}
                    disabled={busy || s.user_id === selfId}
                    onChange={(e) => act(s.user_id, s.full_name, "set-role", { role: e.target.value })}
                    className="rounded-lg border border-navy/20 bg-white px-2 py-1 text-sm text-navy disabled:opacity-60"
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_LABELS[r]}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="px-4 py-3">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      s.active ? "bg-emerald-100 text-emerald-700" : "bg-mist text-navy/60"
                    }`}
                  >
                    {s.active ? "Active" : "Deactivated"}
                  </span>
                </td>
                {accountActions && (
                <td className="px-4 py-3">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className={SMALL}
                      disabled={busy}
                      onClick={() => act(s.user_id, s.full_name, "reset-password")}
                    >
                      New password
                    </button>
                    {s.active ? (
                      <button
                        type="button"
                        className={SMALL}
                        disabled={busy}
                        onClick={() => act(s.user_id, s.full_name, "deactivate")}
                      >
                        Deactivate
                      </button>
                    ) : (
                      <button
                        type="button"
                        className={SMALL}
                        disabled={busy}
                        onClick={() => act(s.user_id, s.full_name, "reactivate")}
                      >
                        Reactivate
                      </button>
                    )}
                  </div>
                </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
