"use client";

import Image from "next/image";
import { createContext, useContext, type ReactNode } from "react";
import { initials } from "@/components/staff/ui";
import type { Photos } from "@/lib/staffPhotos";

const PhotoContext = createContext<Photos>({ url: {}, ids: {} });

export function PhotoProvider({ photos, children }: { photos: Photos; children: ReactNode }) {
  return <PhotoContext.Provider value={photos}>{children}</PhotoContext.Provider>;
}

// A person's photo, or their initials until they add one.
export default function Avatar({
  id,
  name,
  className = "h-9 w-9 text-xs",
  staffOnly,
}: {
  id?: string | null;
  name: string;
  className?: string;
  /** Show nothing when the name isn't a staff member's. */
  staffOnly?: boolean;
}) {
  const photos = useContext(PhotoContext);
  const who = id ?? photos.ids[name];
  if (staffOnly && !who) return null;
  const src = who ? photos.url[who] : undefined;
  return src ? (
    // "unoptimized": the picture is private, so the browser fetches it itself.
    <Image unoptimized src={src} alt="" width={256} height={256} className={`shrink-0 rounded-full object-cover ${className}`} />
  ) : (
    <span aria-hidden="true" className={`staff-initials inline-flex shrink-0 items-center justify-center rounded-full bg-navy font-serif text-white ${className}`}>
      {initials(name)}
    </span>
  );
}
