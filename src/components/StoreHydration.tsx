"use client";

import { useEffect, useState } from "react";
import { useAppStore } from "@/store/useAppStore";

/** Loads saved data from localStorage before showing the app. */
export function StoreHydration({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve(useAppStore.persist.rehydrate()).then(() => {
      if (!cancelled) setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!ready) {
    return <div className="p-8 text-center text-slate-400">กำลังโหลด…</div>;
  }
  return <>{children}</>;
}
