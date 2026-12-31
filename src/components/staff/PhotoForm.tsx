"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type ChangeEvent } from "react";
import { BTN_QUIET } from "@/components/staff/ui";

const SIDE = 256;

// Cuts the middle square out of the picture and shrinks it. Redrawing it also
// drops whatever the camera saved with it, such as where it was taken.
async function square(file: File): Promise<Blob> {
  const picture = await createImageBitmap(file, { imageOrientation: "from-image" });
  const cut = Math.min(picture.width, picture.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIDE;
  const draw = canvas.getContext("2d")!;
  draw.fillStyle = "#fff";
  draw.fillRect(0, 0, SIDE, SIDE);
  draw.imageSmoothingQuality = "high";
  draw.drawImage(picture, (picture.width - cut) / 2, (picture.height - cut) / 2, cut, cut, 0, 0, SIDE, SIDE);
  picture.close();
  return new Promise((done, fail) => canvas.toBlob((b) => (b ? done(b) : fail(new Error("no picture"))), "image/jpeg", 0.88));
}

export default function PhotoForm({ hasPhoto }: { hasPhoto: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function send(method: "POST" | "DELETE", body?: Blob) {
    const res = await fetch("/api/staff/photo", { method, headers: body ? { "Content-Type": "image/jpeg" } : undefined, body });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Could not save.");
    router.refresh();
  }

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  function pick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    run(async () => {
      const small = await square(file).catch(() => {
        throw new Error("That picture couldn't be opened. Choose a JPG or PNG.");
      });
      await send("POST", small);
    });
  }

  return (
    <div className="mt-4">
      <input ref={input} type="file" accept="image/*" aria-label="Choose a photo" className="hidden" onChange={pick} />
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} className={BTN_QUIET} onClick={() => input.current?.click()}>
          {busy ? "Saving…" : hasPhoto ? "Change photo" : "Add your photo"}
        </button>
        {hasPhoto && (
          <button type="button" disabled={busy} className={BTN_QUIET} onClick={() => run(() => send("DELETE"))}>
            Remove
          </button>
        )}
      </div>
      <p className="mt-2 text-xs text-navy/50">Only signed-in staff can see it.</p>
      {error && <p role="alert" className="mt-2 text-sm text-red-600">{error}</p>}
    </div>
  );
}
