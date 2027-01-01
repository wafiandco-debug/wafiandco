"use client";

import { useEffect } from "react";
import { celebrate } from "@/components/staff/celebrate";

/** Confetti the first time something is seen on this device. */
export default function CelebrateOnce({ id }: { id: string }) {
  useEffect(() => {
    const key = `staff-celebrated:${id}`;
    const timer = setTimeout(() => {
      try {
        if (localStorage.getItem(key)) return;
        localStorage.setItem(key, "1");
      } catch {
        // Private browsing: celebrate anyway.
      }
      celebrate();
    }, 400);
    return () => clearTimeout(timer);
  }, [id]);
  return null;
}
