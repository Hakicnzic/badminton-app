"use client";

import { useState } from "react";
import { SCHOOL_LOGO_SRC, SCHOOL_NAME } from "@/lib/branding";

/** Shows the school logo, or the badminton mark if the logo file is not there yet. */
export function SchoolLogo({ size = 48 }: { size?: number }) {
  const [missing, setMissing] = useState(false);
  if (missing) {
    return (
      <span
        className="flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-pink-400 to-sky-400 text-white shadow-sm"
        style={{ width: size, height: size, fontSize: size * 0.5 }}
        aria-hidden="true"
      >
        🏸
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- plain file from /public, may be absent
    <img
      src={SCHOOL_LOGO_SRC}
      alt={`ตราโรงเรียน ${SCHOOL_NAME}`}
      width={size}
      height={size}
      className="shrink-0 object-contain"
      style={{ width: size, height: size }}
      onError={() => setMissing(true)}
    />
  );
}
