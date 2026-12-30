"use client";

import { useState, type FormEvent } from "react";
import { BTN, INPUT } from "@/components/staff/ui";

export default function StaffLoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch("/api/staff/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Login failed.");
      window.location.href = data.mustChangePassword ? "/staff/change-password" : "/staff";
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed.");
      setSubmitting(false);
    }
  }

  return (
    <div className="staff-photo flex min-h-screen items-center justify-center px-6">
      <form
        onSubmit={handleSubmit}
        className="staff-appear w-full max-w-sm rounded-2xl border border-white/20 bg-white p-8 shadow-2xl"
      >
        <h1 className="font-serif text-2xl text-navy">Staff login</h1>
        <p className="mt-1 text-sm text-navy/60">WAFI & CO. staff area</p>
        <div className="mt-6">
          <label htmlFor="email" className="text-sm font-medium text-navy">
            Email
          </label>
          <input
            id="email"
            type="email"
            required
            autoFocus
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={INPUT}
          />
        </div>
        <div className="mt-4">
          <label htmlFor="password" className="text-sm font-medium text-navy">
            Password
          </label>
          <input
            id="password"
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={INPUT}
          />
        </div>
        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
        <button type="submit" disabled={submitting} className={`mt-6 w-full ${BTN}`}>
          {submitting ? "Signing in…" : "Sign in"}
        </button>
        <p className="mt-4 text-xs text-navy/50">
          Forgot your password? Ask the admin to issue a new temporary one.
        </p>
      </form>
    </div>
  );
}
