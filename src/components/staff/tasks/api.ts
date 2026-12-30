"use client";

// Calls a staff API and returns its JSON, or throws the server's message.
export async function call<T>(url: string, method = "GET", body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
    });
  } catch {
    throw new Error("No connection. Check the internet and try again.");
  }
  if (res.status === 401) {
    window.location.assign("/staff/login");
    throw new Error("Please sign in again.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "That didn't work. Please try again.");
  return data as T;
}
