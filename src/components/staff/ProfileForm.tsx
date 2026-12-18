"use client";

import { useState, type FormEvent } from "react";
import { BTN, INPUT } from "@/components/staff/ui";

export default function ProfileForm({
  email,
  initialPhone,
}: {
  email: string;
  initialPhone: string;
}) {
  const [phone, setPhone] = useState(initialPhone);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [message, setMessage] = useState("");

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setState("saving");
    setMessage("");
    try {
      const res = await fetch("/api/staff/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not save.");
      setState("saved");
      setMessage("Saved.");
    } catch (err) {
      setState("error");
      setMessage(err instanceof Error ? err.message : "Could not save.");
    }
  }

  return (
    <form onSubmit={handleSubmit} className="mt-4">
      <label htmlFor="profile-email" className="text-sm font-medium text-navy">
        Email
      </label>
      <input
        id="profile-email"
        value={email}
        disabled
        className={`${INPUT} bg-mist/30 text-navy/60`}
      />
      <label htmlFor="profile-phone" className="mt-4 block text-sm font-medium text-navy">
        Phone
      </label>
      <input
        id="profile-phone"
        type="tel"
        value={phone}
        onChange={(e) => {
          setPhone(e.target.value);
          setState("idle");
        }}
        className={INPUT}
      />
      <div className="mt-5 flex items-center gap-4">
        <button type="submit" disabled={state === "saving"} className={BTN}>
          {state === "saving" ? "Saving…" : "Save"}
        </button>
        {message && (
          <p className={`text-sm ${state === "error" ? "text-red-600" : "text-emerald-600"}`}>
            {message}
          </p>
        )}
      </div>
    </form>
  );
}
