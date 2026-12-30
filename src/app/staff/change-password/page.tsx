"use client";

import { useState, type FormEvent } from "react";
import { BTN, INPUT } from "@/components/staff/ui";

export default function ChangePasswordPage() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    if (next !== confirm) {
      setError("The two new passwords don't match.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/staff/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword: current, newPassword: next }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not change the password.");
      window.location.href = data.signInAgain ? "/staff/login" : "/staff";
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not change the password.");
      setSubmitting(false);
    }
  }

  async function signOut() {
    await fetch("/api/staff/logout", { method: "POST" });
    window.location.href = "/staff/login";
  }

  return (
    <div className="staff-photo flex min-h-screen items-center justify-center px-6">
      <form
        onSubmit={handleSubmit}
        className="staff-appear w-full max-w-sm rounded-2xl border border-white/20 bg-white p-8 shadow-2xl"
      >
        <h1 className="font-serif text-2xl text-navy">Choose a new password</h1>
        <p className="mt-1 text-sm text-navy/60">
          Replace the temporary password you were given. Use at least 10 characters, with letters
          and numbers.
        </p>
        <div className="mt-6">
          <label htmlFor="current" className="text-sm font-medium text-navy">
            Current (temporary) password
          </label>
          <input
            id="current"
            type="password"
            required
            autoComplete="current-password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            className={INPUT}
          />
        </div>
        <div className="mt-4">
          <label htmlFor="next" className="text-sm font-medium text-navy">
            New password
          </label>
          <input
            id="next"
            type="password"
            required
            minLength={10}
            autoComplete="new-password"
            value={next}
            onChange={(e) => setNext(e.target.value)}
            className={INPUT}
          />
        </div>
        <div className="mt-4">
          <label htmlFor="confirm" className="text-sm font-medium text-navy">
            Confirm new password
          </label>
          <input
            id="confirm"
            type="password"
            required
            minLength={10}
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            className={INPUT}
          />
        </div>
        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
        <button type="submit" disabled={submitting} className={`mt-6 w-full ${BTN}`}>
          {submitting ? "Saving…" : "Save password"}
        </button>
        <button
          type="button"
          onClick={signOut}
          className="mt-3 w-full text-center text-xs text-navy/50 hover:text-saffron"
        >
          Sign out instead
        </button>
      </form>
    </div>
  );
}
